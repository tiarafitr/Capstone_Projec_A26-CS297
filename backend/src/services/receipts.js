import crypto from 'node:crypto';
import fs from 'node:fs';
import { query, withTransaction } from '../db.js';
import { Errors } from '../lib/errors.js';
import { businessDate } from '../lib/time.js';
import { config } from '../config.js';
import { callAi, buildCatalog } from '../lib/ai.js';
import { validateAiResponse } from '../lib/aiResponseSchema.js';
import { matchItem, ISSUES } from '../lib/matcher.js';
import { normalizeName } from '../lib/normalize.js';

function sha256File(path) {
  return crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
}

async function loadProducts(client) {
  const { rows } = await client.query(
    'SELECT id, name, unit, is_active FROM products'
  );
  return rows;
}

async function loadAliases(client) {
  const { rows } = await client.query('SELECT alias_key, product_id FROM product_aliases');
  return new Map(rows.map((r) => [r.alias_key, r.product_id]));
}

/** Bangun content_fingerprint: nomor+pemasok+tanggal bila ada; kalau tidak tanggal+daftar barang&jumlah. */
function buildFingerprint(ai, items) {
  if (ai.receipt_number && ai.supplier_name && ai.receipt_date) {
    return `num:${ai.receipt_number}|sup:${normalizeName(ai.supplier_name)}|date:${ai.receipt_date}`;
  }
  const parts = items
    .map((it) => `${normalizeName(it.raw_name)}:${it.raw_quantity ?? ''}`)
    .sort()
    .join(';');
  return `date:${ai.receipt_date || ''}|items:${parts}`;
}

function qualityFlagsFromAI(ai) {
  const flags = [];
  const q = (ai && ai.quality) || {};
  if (q.is_blurry === true) flags.push('is_blurry');
  if (q.is_cropped === true) flags.push('is_cropped');
  return flags;
}

/**
 * Proses unggah struk: SHA -> cek duplikat -> AI (LUAR transaksi) -> validasi ->
 * simpan scan + items -> keputusan awal (auto-apply atau needs_review).
 *
 * @returns {object} scan lengkap + meta
 */
export async function createScan({ file, actor, scenario, acknowledgeDuplicate }) {
  if (!file) throw Errors.imageRequired();

  // 1) SHA-256 SEBELUM AI.
  const sha = sha256File(file.path);

  // 2) Cek duplikat berkas pada scan yang masih hidup (processing/needs_review/confirmed).
  const lookback = config.receipt.duplicateLookbackDays;
  const dupFile = await query(
    `SELECT id, status FROM receipt_scans
      WHERE image_sha256 = $1
        AND status IN ('processing','needs_review','confirmed')
        AND created_at > now() - ($2 || ' days')::interval
      LIMIT 1`,
    [sha, lookback]
  );
  if (dupFile.rows.length > 0) {
    // AI TIDAK dipanggil (dijamin: callAi tidak dipanggil di jalur ini).
    // Hapus berkas yang baru diunggah karena tidak dipakai.
    safeUnlink(file.path);
    throw Errors.conflict('DUPLICATE_RECEIPT', 'Foto struk ini sudah pernah dipindai.', {
      existing_scan_id: dupFile.rows[0].id,
      status: dupFile.rows[0].status,
    });
  }

  // 3) Panggil AI DI LUAR transaksi DB. Katalog (barang aktif + alias) untuk
  //    jalur http dibangun lebih dulu lewat pool.
  let aiRaw = null;
  let aiError = null;
  const startedAt = Date.now();
  try {
    let catalog = [];
    if (config.ai.provider === 'http') {
      catalog = await buildCatalog({ query });
    }
    aiRaw = await callAi({ imageBuffer: fs.readFileSync(file.path), imageMime: file.mimetype, scenario, catalog });
  } catch (err) {
    aiError = err;
  }
  const aiDurationMs = Date.now() - startedAt;

  // Simpan berkas permanen sebelum menulis scan (image_path dipakai di DB).
  const imagePath = file.path;

  // 4) Validasi respons AI & tentukan hasil.
  let validated = null;
  let failure = aiError; // kode AI_TIMEOUT / AI_UNAVAILABLE
  if (!failure && aiRaw) {
    const v = validateAiResponse(aiRaw);
    if (!v.ok) {
      failure = { code: 'AI_INVALID_RESPONSE', reason: v.reason };
    } else if (v.value.status === 'failed') {
      failure = { code: 'AI_EXTRACTION_FAILED', reason: v.value.error_code || 'AI gagal membaca struk' };
    } else if (v.value.items.length === 0) {
      failure = { code: 'NO_ITEMS_DETECTED', reason: 'Tidak ada barang terdeteksi' };
    } else {
      validated = v.value;
    }
  }

  // Semua kegagalan: simpan scan failed (ai_raw & ai_duration_ms SELALU), stok tak berubah.
  if (failure) {
    const scan = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO receipt_scans
           (status, uploaded_by, image_path, image_mime, image_size, image_sha256,
            ai_raw, ai_duration_ms, error_code, quality_flags, business_date)
         VALUES ('failed', $1, $2, $3, $4, $5, $6, $7, $8, '{}', $9)
         RETURNING *`,
        [
          actor.id,
          imagePath,
          file.mimetype,
          file.size,
          sha,
          aiRaw ? JSON.stringify(aiRaw) : null,
          aiDurationMs,
          failure.code,
          businessDate(),
        ]
      );
      return rows[0];
    });
    return { scan, failed: true, failure, meta: failureMeta(failure.code, scan.id) };
  }

  // 5) Sukses parsing: matcher + keputusan.
  return withTransaction(async (client) => {
    const products = await loadProducts(client);
    const aliases = await loadAliases(client);

    const matched = validated.items.map((it) => {
      const m = matchItem(
        {
          raw_name: it.raw_name,
          raw_quantity: it.raw_quantity,
          raw_unit: it.raw_unit,
          aiProductId: it.product_id,
          aiConfidence: it.match_confidence ?? it.ai_confidence,
        },
        products,
        aliases
      );
      return { raw: it, matched: m };
    });

    const fingerprint = buildFingerprint(validated, validated.items);

    // Deteksi duplikat isi (struk sudah confirmed dalam jendela).
    const dupContent = await client.query(
      `SELECT id FROM receipt_scans
        WHERE content_fingerprint = $1
          AND status = 'confirmed'
          AND created_at > now() - ($2 || ' days')::interval
        LIMIT 1`,
      [fingerprint, lookback]
    );
    const suspectedDuplicate = dupContent.rows.length > 0;
    const duplicateOf = suspectedDuplicate ? dupContent.rows[0].id : null;

    // Semua baris cocok otomatis? Tidak boleh ADA issue sama sekali
    // (termasuk NAME_UNREADABLE, QUANTITY_UNREADABLE, UNIT_MISMATCH, dst.)
    // dan quantity harus terisi.
    const allAuto = matched.every(
      (m) =>
        m.matched.product_id &&
        m.matched.issues.length === 0 &&
        m.matched.quantity !== null &&
        (m.matched.match_method !== 'similarity' || m.matched.match_score >= 0.86)
    );

    const qualityFlags = qualityFlagsFromAI(validated);
    const photoOk = qualityFlags.length === 0;

    // Keputusan.
    let status = 'needs_review';
    let autoApplied = false;
    if (allAuto && !suspectedDuplicate && photoOk && config.receipt.autoApply) {
      status = 'confirmed';
      autoApplied = true;
    }

    // Insert scan.
    const { rows: scanRows } = await client.query(
      `INSERT INTO receipt_scans
         (status, uploaded_by, image_path, image_mime, image_size, image_sha256,
          supplier_name, receipt_number, receipt_date, content_fingerprint,
          duplicate_of, quality_flags, ai_raw, ai_duration_ms,
          auto_applied, confirmed_at, business_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        status,
        actor.id,
        imagePath,
        file.mimetype,
        file.size,
        sha,
        validated.supplier_name || null,
        validated.receipt_number || null,
        validated.receipt_date || null,
        fingerprint,
        duplicateOf,
        qualityFlags,
        JSON.stringify(aiRaw),
        aiDurationMs,
        autoApplied,
        autoApplied ? new Date() : null,
        businessDate(),
      ]
    );
    const scan = scanRows[0];

    // Insert items.
    const itemRows = [];
    for (let i = 0; i < matched.length; i++) {
      const { raw, matched: m } = matched[i];
      const okMatch = m.product_id && m.issues.length === 0 && m.quantity;
      const itemStatus = okMatch ? 'matched' : (m.product_id === null && m.issues.includes(ISSUES.NO_MATCH) ? 'unregistered' : 'needs_review');
      const { rows } = await client.query(
        `INSERT INTO receipt_scan_items
           (scan_id, line_no, raw_name, raw_quantity, raw_unit, quantity, product_id,
            status, issues, match_method, match_score, ai_confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          scan.id,
          i + 1,
          raw.raw_name,
          String(raw.raw_quantity ?? ''),
          raw.raw_unit,
          m.quantity,
          m.product_id,
          itemStatus,
          m.issues,
          m.match_method,
          m.match_score,
          raw.ai_confidence ?? raw.match_confidence,
        ]
      );
      itemRows.push(rows[0]);
    }

    // Auto-apply: stok langsung bertambah untuk semua item matched.
    if (autoApplied) {
      await applyScanStock(client, scan, itemRows, actor.id);
    }

    const full = await fetchScan(client, scan.id);
    return { scan: full, failed: false, meta: { replayed: false } };
  });
}

function failureMeta(code, scanId) {
  return {
    fallback: 'manual_stock_in',
    scan_id: scanId,
    reason: code,
  };
}

async function applyScanStock(client, scan, itemRows, actorId) {
  for (const it of itemRows) {
    if (it.status !== 'matched' || !it.product_id || !it.quantity) continue;
    await client.query(
      `INSERT INTO stock_movements
         (product_id, direction, reason, quantity, stock_before, stock_after,
          receipt_scan_item_id, created_by, business_date)
       VALUES ($1, 'in', 'purchase_scan', $2, 0, 0, $3, $4, $5)`,
      [it.product_id, it.quantity, it.id, actorId, scan.business_date]
    );
  }
}

async function fetchScan(client, scanId) {
  const { rows } = await client.query('SELECT * FROM receipt_scans WHERE id = $1', [scanId]);
  if (rows.length === 0) return null;
  const scan = rows[0];
  const items = await client.query(
    'SELECT * FROM receipt_scan_items WHERE scan_id = $1 ORDER BY line_no',
    [scanId]
  );
  const st = await client.query(
    `SELECT stock_status, stock_status_label FROM v_product_stock WHERE id = ANY($1::uuid[])`,
    [[...new Set(items.rows.map((i) => i.product_id).filter(Boolean))]]
  );
  return { ...scan, items: items.rows };
}

function safeUnlink(p) {
  try {
    fs.unlinkSync(p);
  } catch (_) {
    /* ignore */
  }
}

export async function getScan(id) {
  return withTransaction(async (client) => fetchScan(client, id));
}

export async function listScans({ status, limit = 50, offset = 0 }) {
  const where = [];
  const params = [];
  let i = 1;
  if (status) {
    where.push(`s.status = $${i++}`);
    params.push(status);
  }
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const off = Math.max(Number(offset) || 0, 0);
  const { rows } = await query(
    `SELECT s.*, u.full_name AS uploaded_by_name
       FROM receipt_scans s JOIN users u ON u.id = s.uploaded_by
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY s.created_at DESC LIMIT ${lim} OFFSET ${off}`,
    params
  );
  return rows;
}

/** PATCH item: koreksi product_id/quantity, atau verified/skip. */
export async function patchScanItem(scanId, itemId, body, actor) {
  return withTransaction(async (client) => {
    const scanRes = await client.query('SELECT * FROM receipt_scans WHERE id = $1 FOR UPDATE', [scanId]);
    if (scanRes.rows.length === 0) throw Errors.notFound('Scan');
    const scan = scanRes.rows[0];
    if (scan.status === 'confirmed' || scan.status === 'rejected') {
      throw Errors.conflict('SCAN_FINALIZED', 'Scan sudah final; tidak bisa diubah.');
    }
    const itemRes = await client.query(
      'SELECT * FROM receipt_scan_items WHERE id = $1 AND scan_id = $2',
      [itemId, scanId]
    );
    if (itemRes.rows.length === 0) throw Errors.notFound('Item scan');
    const item = itemRes.rows[0];

    const sets = [];
    const params = [];
    let i = 1;
    const upd = (col, val) => {
      sets.push(`${col} = $${i++}`);
      params.push(val);
    };

    if (body.product_id !== undefined) {
      if (body.product_id === null) {
        upd('product_id', null);
        upd('status', 'unregistered');
      } else {
        const p = await client.query('SELECT id, is_active FROM products WHERE id = $1', [body.product_id]);
        if (p.rows.length === 0) throw Errors.unprocessable('PRODUCT_NOT_FOUND', 'Barang tidak ditemukan.', { product_id: body.product_id });
        if (!p.rows[0].is_active) throw Errors.unprocessable('PRODUCT_INACTIVE', 'Barang nonaktif.', { product_id: body.product_id });
        upd('product_id', body.product_id);
      }
      upd('corrected', true);
      upd('corrected_by', actor.id);
    }
    if (body.quantity !== undefined) {
      const q = Number(body.quantity);
      if (!Number.isInteger(q) || q <= 0) {
        throw Errors.validation('quantity harus bilangan bulat > 0.', [
          { in: 'body', field: 'quantity', message: 'Jumlah tidak valid.' },
        ]);
      }
      upd('quantity', q);
      upd('corrected', true);
      upd('corrected_by', actor.id);
    }

    // Tentukan status akhir berdasarkan product_id + quantity + issues (verified/skip).
    if (body.skip === true) {
      upd('status', 'skipped');
    }
    if (body.verified === true) {
      upd('status', 'matched');
    }

    if (sets.length === 0) {
      const full = await fetchScan(client, scanId);
      return full;
    }
    params.push(itemId);
    await client.query(`UPDATE receipt_scan_items SET ${sets.join(', ')} WHERE id = $${i}`, params);

    // Setelah koreksi, bila product_id & quantity terisi dan bukan skip -> matched.
    const after = await client.query('SELECT * FROM receipt_scan_items WHERE id = $1', [itemId]);
    const it = after.rows[0];
    if (it.status !== 'skipped' && it.product_id && it.quantity) {
      await client.query(`UPDATE receipt_scan_items SET status = 'matched' WHERE id = $1`, [itemId]);
    }

    return fetchScan(client, scanId);
  });
}

/** POST rematch: jalankan ulang matcher untuk item yang belum matched. */
export async function rematchScan(scanId, actor) {
  return withTransaction(async (client) => {
    const scanRes = await client.query('SELECT * FROM receipt_scans WHERE id = $1 FOR UPDATE', [scanId]);
    if (scanRes.rows.length === 0) throw Errors.notFound('Scan');
    if (scanRes.rows[0].status === 'confirmed' || scanRes.rows[0].status === 'rejected') {
      throw Errors.conflict('SCAN_FINALIZED', 'Scan sudah final.');
    }
    const products = await loadProducts(client);
    const aliases = await loadAliases(client);
    const items = await client.query('SELECT * FROM receipt_scan_items WHERE scan_id = $1', [scanId]);
    for (const it of items.rows) {
      if (it.status === 'skipped') continue;
      const m = matchItem(
        { raw_name: it.raw_name, raw_quantity: it.raw_quantity, raw_unit: it.raw_unit },
        products,
        aliases
      );
      const okMatch = m.product_id && m.issues.length === 0 && m.quantity;
      await client.query(
        `UPDATE receipt_scan_items
            SET product_id = COALESCE($1, product_id), quantity = COALESCE($2, quantity),
                status = $3, issues = $4, match_method = $5, match_score = $6
          WHERE id = $7`,
        [
          m.product_id,
          m.quantity,
          okMatch ? 'matched' : (m.issues.includes(ISSUES.NO_MATCH) ? 'unregistered' : 'needs_review'),
          m.issues,
          m.match_method,
          m.match_score,
          it.id,
        ]
      );
    }
    return fetchScan(client, scanId);
  });
}

/**
 * POST confirm: finalisasi. Aman diulang (replayed). Menambah stok sekali.
 *   - 422 SCAN_NOT_READY (details.open_items) bila masih ada item belum matched.
 *   - 422 SCAN_EMPTY bila tidak ada item sama sekali.
 *   - Duplikat isi: penjaga -> 403; pemilik perlu acknowledge_duplicate:true.
 */
export async function confirmScan(scanId, { actor, acknowledgeDuplicate }) {
  return withTransaction(async (client) => {
    const scanRes = await client.query('SELECT * FROM receipt_scans WHERE id = $1 FOR UPDATE', [scanId]);
    if (scanRes.rows.length === 0) throw Errors.notFound('Scan');
    const scan = scanRes.rows[0];

    if (scan.status === 'confirmed') {
      const full = await fetchScan(client, scanId);
      return { scan: full, replayed: true };
    }
    if (scan.status === 'rejected') {
      throw Errors.conflict('SCAN_REJECTED', 'Scan sudah ditolak.');
    }

    const items = await client.query(
      'SELECT * FROM receipt_scan_items WHERE scan_id = $1 ORDER BY line_no',
      [scanId]
    );
    if (items.rows.length === 0) {
      throw Errors.unprocessable('SCAN_EMPTY', 'Scan tidak punya item.');
    }
    const openItems = items.rows
      .filter((it) => it.status !== 'matched' && it.status !== 'skipped')
      .map((it) => it.id);
    if (openItems.length > 0) {
      throw Errors.unprocessable('SCAN_NOT_READY', 'Masih ada item yang perlu ditinjau.', {
        open_items: openItems,
      });
    }

    // Duplikat isi: dicek saat scan dibuat (duplicate_of). Bila terdeteksi,
    // hanya pemilik dengan acknowledge_duplicate:true yang boleh lanjut.
    if (scan.duplicate_of) {
      if (actor.role !== 'owner') {
        throw Errors.forbidden('Struk diduga duplikat; hanya pemilik yang bisa menyetujui.');
      }
      if (acknowledgeDuplicate !== true) {
        throw Errors.conflict('DUPLICATE_RECEIPT', 'Struk diduga duplikat; perlukan acknowledge_duplicate: true.', {
          existing_scan_id: scan.duplicate_of,
        });
      }
      await client.query('UPDATE receipt_scans SET duplicate_ack = true WHERE id = $1', [scanId]);
    }

    // Simpan alias untuk item yang dipetakan penjaga (nama struk -> produk).
    for (const it of items.rows) {
      if (it.product_id && it.status === 'matched' && it.raw_name) {
        const aliasKey = normalizeName(it.raw_name);
        if (aliasKey) {
          await client.query(
            `INSERT INTO product_aliases (product_id, alias, created_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (alias_key) DO NOTHING`,
            [it.product_id, it.raw_name, actor.id]
          );
        }
      }
    }

    // Tambah stok (sekali).
    await applyScanStock(client, scan, items.rows, actor.id);

    await client.query(
      `UPDATE receipt_scans SET status = 'confirmed', confirmed_at = now(), auto_applied = false
        WHERE id = $1`,
      [scanId]
    );

    const full = await fetchScan(client, scanId);
    return { scan: full, replayed: false };
  });
}

export async function rejectScan(scanId, { reason, actor }) {
  return withTransaction(async (client) => {
    const scanRes = await client.query('SELECT * FROM receipt_scans WHERE id = $1 FOR UPDATE', [scanId]);
    if (scanRes.rows.length === 0) throw Errors.notFound('Scan');
    if (scanRes.rows[0].status === 'confirmed') {
      throw Errors.conflict('SCAN_ALREADY_CONFIRMED', 'Scan sudah dikonfirmasi.');
    }
    await client.query(
      `UPDATE receipt_scans SET status = 'rejected', reject_reason = $1 WHERE id = $2`,
      [reason || null, scanId]
    );
    return fetchScan(client, scanId);
  });
}
