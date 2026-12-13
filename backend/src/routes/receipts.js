import { Router } from 'express';
import fs from 'node:fs';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadImage } from '../lib/upload.js';
import { Errors } from '../lib/errors.js';
import {
  createScan,
  getScan,
  listScans,
  patchScanItem,
  rematchScan,
  confirmScan,
  rejectScan,
} from '../services/receipts.js';

const router = Router();
router.use(authenticate);

// Pemilik & penjaga dapat memindai (penjaga memindai struk belanja).
// Approve-duplikat & beberapa aksi hanya pemilik (dicek di service/kontroler).

// POST /receipts — unggah gambar struk + proses AI.
router.post('/', uploadImage, async (req, res, next) => {
  try {
    const scenario = req.query.scenario || req.body?.scenario;
    const ack = String(req.query.acknowledge_duplicate || req.body?.acknowledge_duplicate || '') === 'true';
    const result = await createScan({ file: req.file, actor: req.user, scenario, acknowledgeDuplicate: ack });
    if (result.failed) {
      // Kegagalan AI: scan tersimpan failed; kode error sesuai jenisnya.
      const failureStatus = {
        AI_TIMEOUT: 504,
        AI_UNAVAILABLE: 502,
        AI_INVALID_RESPONSE: 502,
        AI_EXTRACTION_FAILED: 422,
        NO_ITEMS_DETECTED: 422,
      }[result.failure.code] || 422;
      return res.status(failureStatus).json({
        error: {
          code: result.failure.code,
          message: result.failure.reason || 'Gagal membaca struk.',
          details: result.meta,
        },
        data: null,
      });
    }
    res.status(201).json({ data: result.scan, meta: result.meta });
  } catch (err) {
    next(err);
  }
});

// GET /receipts
router.get('/', async (req, res, next) => {
  try {
    const items = await listScans({ status: req.query.status, limit: req.query.limit, offset: req.query.offset });
    res.json({ data: items });
  } catch (err) {
    next(err);
  }
});

// GET /receipts/:id
router.get('/:id', async (req, res, next) => {
  try {
    const scan = await getScan(req.params.id);
    if (!scan) throw Errors.notFound('Scan');
    res.json({ data: scan });
  } catch (err) {
    next(err);
  }
});

// GET /receipts/:id/image — butuh Authorization (stream berkas).
router.get('/:id/image', async (req, res, next) => {
  try {
    const scan = await getScan(req.params.id);
    if (!scan) throw Errors.notFound('Scan');
    if (!fs.existsSync(scan.image_path)) throw Errors.notFound('Berkas gambar');
    res.setHeader('Content-Type', scan.image_mime);
    fs.createReadStream(scan.image_path).pipe(res);
  } catch (err) {
    next(err);
  }
});

// PATCH /receipts/:id/items/:itemId
router.patch('/:id/items/:itemId', async (req, res, next) => {
  try {
    const scan = await patchScanItem(req.params.id, req.params.itemId, req.body || {}, req.user);
    res.json({ data: scan });
  } catch (err) {
    next(err);
  }
});

// POST /receipts/:id/rematch
router.post('/:id/rematch', async (req, res, next) => {
  try {
    const scan = await rematchScan(req.params.id, req.user);
    res.json({ data: scan });
  } catch (err) {
    next(err);
  }
});

// POST /receipts/:id/confirm
router.post('/:id/confirm', async (req, res, next) => {
  try {
    const ack = (req.body || {}).acknowledge_duplicate === true;
    const result = await confirmScan(req.params.id, { actor: req.user, acknowledgeDuplicate: ack });
    res.json({ data: result.scan, meta: { replayed: result.replayed } });
  } catch (err) {
    next(err);
  }
});

// POST /receipts/:id/reject
router.post('/:id/reject', async (req, res, next) => {
  try {
    const scan = await rejectScan(req.params.id, { reason: (req.body || {}).reason, actor: req.user });
    res.json({ data: scan });
  } catch (err) {
    next(err);
  }
});

export default router;
