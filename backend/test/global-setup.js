// globalSetup vitest: pastikan skema ada di DB test sebelum test jalan.
// Idempoten — aman dijalankan tiap kali (migrate.js mencatat schema_migrations).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migratePath = path.resolve(__dirname, '../scripts/migrate.js');

export default async function globalSetup() {
  if (!process.env.DATABASE_URL) return; // biarkan test memberi error jelas sendiri
  execFileSync(process.execPath, [migratePath], {
    env: { ...process.env },
    stdio: 'ignore',
  });
}
