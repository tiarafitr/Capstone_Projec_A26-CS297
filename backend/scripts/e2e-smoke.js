// e2e-smoke.js — uji alur A→F terhadap SERVER YANG BENAR-BENAR DIJALANKAN
// (bukan app in-process). Dipakai untuk membuktikan koleksi request hidup.
//
// Pakai:
//   DATABASE_URL=... JWT_SECRET=... PORT=4055 node scripts/e2e-smoke.js
// Skrip ini:
//   1) spawn `node src/server.js` (server asli) di PORT
//   2) tunggu siap
//   3) jalankan A→F lewat fetch ke http://localhost:PORT
//   4) matikan server
// Exit code != 0 bila ada langkah gagal.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = process.env.PORT || '4055';
const BASE = `http://localhost:${PORT}/api/v1`;

function log(ok, label, extra = '') {
  const mark = ok ? '✓' : '×';
  console.log(`${mark} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) process.exitCode = 1;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url + '/auth/me');
      if (r.status > 0) return;
    } catch (_) {
      // belum siap
    }
    await sleep(200);
  }
  throw new Error('server tidak siap');
}

async function main() {
  // 1) jalankan server asli.
  const child = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, PORT },
    stdio: 'inherit',
  });

  const cleanup = () => {
    try {
      child.kill('SIGTERM');
    } catch (_) {}
  };
  process.on('exit', cleanup);

  try {
    await waitForServer(BASE);

    // A. Login.
    const login = async (identifier, password) => {
      const r = await fetch(`${BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      return r.json();
    };
    const owner = await login('pemilik', 'owner12345');
    const keeper = await login('penjaga', 'keeper12345');
    log(!!owner.data?.token, 'A. login pemilik');
    log(!!keeper.data?.token, 'A. login penjaga');
    const H = (t) => ({ Authorization: `Bearer ${t}` });

    // B. Daftar barang (pemilik).
    const products = await (await fetch(`${BASE}/products`, { headers: H(owner.data.token) })).json();
    log(Array.isArray(products.data) && products.data.length > 0, 'B. daftar barang', `${products.data?.length} barang`);
    const gula = products.data.find((p) => /gula/i.test(p.name)) || products.data[0];
    const indomie = products.data.find((p) => /indomie/i.test(p.name)) || products.data[1] || products.data[0];

    // C. Stok masuk.
    const sin = await fetch(`${BASE}/stock/in`, {
      method: 'POST',
      headers: { ...H(owner.data.token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: `e2e-stok-${Date.now()}`, items: [{ product_id: gula.id, quantity: 5 }] }),
    });
    log([200, 201].includes(sin.status), 'C. stok masuk', `status ${sin.status}`);

    // D. Pindai struk (mock review) — pakai berkas PNG contoh.
    const fs = await import('node:fs');
    const png = fs.readFileSync(new URL('../../docs/contoh-struk-e2e.png', import.meta.url));
    const form = new FormData();
    form.append('image', new Blob([png], { type: 'image/png' }), 'struk.png');
    const scanRes = await fetch(`${BASE}/receipts?scenario=review`, { method: 'POST', headers: H(keeper.data.token), body: form });
    const scan = await scanRes.json();
    log(scanRes.status === 201, 'D. pindai struk (review)', `status ${scanRes.status}, scan ${scan.data?.status}`);
    const scanId = scan.data?.id;
    const openItem = scan.data?.items?.find((i) => i.status !== 'matched');
    log(true, 'D. status item', (scan.data?.items || []).map((i) => `${i.raw_name}=${i.status}(${(i.issues || []).join(',')})`).join(' | '));

    // E. Koreksi + confirm.
    if (scanId) {
      const gulaInScan = products.data.find((p) => /gula/i.test(p.name));
      const openItems = (scan.data?.items || []).filter((i) => i.status !== 'matched');
      for (const it of openItems) {
        // Item tak terdaftar -> petakan ke Gula; item UNIT_MISMATCH -> verified (penjaga menyetujui).
        const body = {};
        if (it.status === 'unregistered') body.product_id = gulaInScan.id;
        body.verified = true;
        const patch = await fetch(`${BASE}/receipts/${scanId}/items/${it.id}`, {
          method: 'PATCH',
          headers: { ...H(keeper.data.token), 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        log(patch.status === 200, `D. koreksi item ${it.raw_name}`);
      }
      const conf = await fetch(`${BASE}/receipts/${scanId}/confirm`, {
        method: 'POST',
        headers: { ...H(keeper.data.token), 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const confBody = await conf.json();
      log(conf.status === 200 && confBody.data?.status === 'confirmed', 'D. confirm scan', conf.status === 200 ? confBody.data?.status : JSON.stringify(confBody));
    }

    // E. Penjualan.
    const sale = await fetch(`${BASE}/sales`, {
      method: 'POST',
      headers: { ...H(keeper.data.token), 'Content-Type': 'application/json', 'Idempotency-Key': `e2e-sale-${Date.now()}` },
      body: JSON.stringify({
        items: [{ product_id: indomie.id, quantity: 2 }],
        payment_method: 'cash',
        amount_paid: 100000,
        confirm_payment: true,
      }),
    });
    const saleBody = await sale.json();
    log(sale.status === 201 && saleBody.data?.status === 'completed', 'E. penjualan', `status ${sale.status}`);

    // F. Dashboard vs laporan.
    const dash = await (await fetch(`${BASE}/dashboard`, { headers: H(owner.data.token) })).json();
    const rep = await (await fetch(`${BASE}/reports/sales`, { headers: H(owner.data.token) })).json();
    const ds = dash.data.sales_today;
    const rs = rep.data.summary;
    const match =
      ds.total_sales === rs.total_sales &&
      ds.transaction_count === rs.transaction_count &&
      ds.items_sold === rs.items_sold &&
      ds.gross_profit === rs.gross_profit;
    log(match, 'F. dashboard == laporan', `total=${rs.total_sales} trx=${rs.transaction_count} items=${rs.items_sold} profit=${rs.gross_profit}`);

    // F-gagal. Penjaga akses laporan -> 403.
    const forbidden = await fetch(`${BASE}/reports/sales`, { headers: H(keeper.data.token) });
    log(forbidden.status === 403, 'F. penjaga /reports -> 403', `status ${forbidden.status}`);

    // Penjaga dashboard tanpa gross_profit (struktural).
    const kDash = await (await fetch(`${BASE}/dashboard`, { headers: H(keeper.data.token) })).json();
    const hasKey = (v) =>
      Array.isArray(v) ? v.some(hasKey) : v && typeof v === 'object' ? Object.hasOwn(v, 'gross_profit') || Object.values(v).some(hasKey) : false;
    log(!hasKey(kDash), 'F. dashboard penjaga tanpa gross_profit');

    console.log(process.exitCode ? '\nE2E GAGAL' : '\nE2E LULUS');
  } finally {
    cleanup();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
  process.exit(1);
});
