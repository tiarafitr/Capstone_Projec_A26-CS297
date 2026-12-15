// 1b-C — Verifikasi Supabase. AMAN: tidak pernah mencetak isi .env / secret.
//
// Yang dijalankan: db:migrate (dari nol), db:seed (katalog), e2e:smoke (server asli),
// plus query diagnostik (version, extensions, pg_policies/pg_class RLS, saldo=buku besar).
// TIDAK menjalankan `npm test` / globalSetup (suite itu menghapus isi tabel).
//
// Pemakaian:
//   node scripts/supabase-verify.js            # baca backend/.env
//   node scripts/supabase-verify.js --dry      # hanya cek koneksi & port, tanpa migrate
//
// Aturan keselamatan:
//   - Kalau port koneksi 6543 (Transaction pooler) -> BERHENTI (exit 2). Wajib 5432 (Session).
//   - Tidak pernah menulis DATABASE_URL/JWT_SECRET ke stdout/stderr.
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dry = process.argv.includes('--dry');

function portOf(url) {
  try {
    const u = new URL(url);
    return u.port || '5432';
  } catch {
    return '(unparseable)';
  }
}

function redact(s) {
  const url = process.env.DATABASE_URL || '';
  const sec = process.env.JWT_SECRET || '';
  let out = String(s);
  if (url) out = out.split(url).join('[DATABASE_URL]');
  if (sec) out = out.split(sec).join('[JWT_SECRET]');
  // juga redaksi pola URI postgres apa pun
  out = out.replace(/postgres(ql)?:\/\/[^\s'"]+/g, '[postgres-url]');
  return out;
}

function run(cmd, args, env) {
  try {
    const out = execFileSync(cmd, args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, out: redact(out) };
  } catch (e) {
    const out = `${e.stdout || ''}\n${e.stderr || ''}`;
    return { ok: false, out: redact(out) };
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL tidak ada di environment/.env — berhenti.');
    process.exit(1);
  }

  const port = portOf(url);
  console.log(`Connection port: ${port} (${port === '6543' ? 'TRANSACTION POOLER' : port === '5432' ? 'SESSION POOLER/default' : 'lain'})`);
  if (port === '6543') {
    console.error('BERHENTI: port 6543 = Transaction pooler. Wajib Session (5432).');
    process.exit(2);
  }

  const client = new pg.Client({
    connectionString: url,
    ssl: url.includes('sslmode=disable') ? false : { rejectUnauthorized: false },
  });
  await client.connect();

  // 1) versi Postgres
  const v = await client.query('SELECT version()');
  console.log('\n[1] version():\n' + v.rows[0].version);

  // Diagnostik: extension & fungsi & timezone & search_path
  const ext = await client.query(
    "SELECT extname FROM pg_extension WHERE extname IN ('citext','pgcrypto') ORDER BY extname"
  );
  console.log('Extensions (citext/pgcrypto):', ext.rows.map((r) => r.extname).join(', ') || '(tidak ada)');
  const hasGen = await client.query("SELECT to_regprocedure('gen_random_uuid()') IS NOT NULL AS has");
  console.log('gen_random_uuid() tersedia:', hasGen.rows[0].has);
  const tz = await client.query('SHOW timezone');
  const sp = await client.query('SHOW search_path');
  console.log('timezone default:', tz.rows[0].TimeZone, '| search_path:', sp.rows[0].search_path);

  if (dry) {
    console.log('\n--dry: berhenti sebelum migrate.');
    await client.end();
    return;
  }

  const env = { ...process.env };

  // 2) db:migrate dari nol
  console.log('\n[2] db:migrate ...');
  const mig = run(process.execPath, ['scripts/migrate.js'], env);
  console.log(mig.out.trim());
  console.log('db:migrate:', mig.ok ? 'LOLOS' : 'GAGAL');

  // 3) db:seed (katalog)
  console.log('\n[3] db:seed ...');
  const seed = run(process.execPath, ['scripts/seed.js'], env);
  console.log(seed.out.trim().split('\n').slice(-3).join('\n'));
  console.log('db:seed:', seed.ok ? 'LOLOS' : 'GAGAL');

  // Cek saldo = buku besar + jumlah produk/kategori/users
  const mismatch = await client.query('SELECT * FROM v_stock_mismatch');
  const counts = await client.query(
    'SELECT (SELECT count(*) FROM products)::int AS products, (SELECT count(*) FROM categories)::int AS categories, (SELECT count(*) FROM users)::int AS users'
  );
  console.log('v_stock_mismatch rows:', mismatch.rows.length, '| counts:', JSON.stringify(counts.rows[0]));

  // 3b) RLS benar-benar aktif tanpa policy
  const rls = await client.query(
    `SELECT c.relname, c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced,
            (SELECT count(*) FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname)::int AS policies
       FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='r'
      ORDER BY c.relname`
  );
  console.log('\n[3b] RLS per tabel public:');
  for (const r of rls.rows) {
    console.log(`  ${r.relname}: rls=${r.rls_enabled} force=${r.rls_forced} policies=${r.policies}`);
  }
  const violations = rls.rows.filter(
    (r) => r.relname !== 'schema_migrations' && (!r.rls_enabled || r.policies > 0)
  );
  console.log('Tabel tanpa RLS atau ber-policy (harus kosong):', violations.length ? violations.map((r) => r.relname) : '(kosong ✓)');

  await client.end();

  // 4) e2e:smoke (server asli) — hanya kalau migrate & seed lolos
  if (mig.ok && seed.ok) {
    console.log('\n[4] e2e:smoke (server asli, alur A→F ...');
    const e2e = run(process.execPath, ['scripts/e2e-smoke.js'], { ...env, PORT: process.env.E2E_PORT || '4056', AI_PROVIDER: env.AI_PROVIDER || 'mock' });
    console.log(e2e.out.trim());
    console.log('e2e:smoke:', e2e.ok ? 'LULUS' : 'GAGAL');
    console.log('\nCATATAN: e2e-smoke meninggalkan data uji di Supabase (1 stok-in, 1 scan/confirm, 1 penjualan untuk akun seed). Belum dibersihkan otomatis.');
  }
}

main().catch((e) => {
  console.error(redact(e && e.message ? e.message : String(e)));
  process.exit(1);
});
