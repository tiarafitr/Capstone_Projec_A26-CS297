import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { getPool } from './db.js';

// Endpoint /health (tanpa /api/v1) diwajibkan API.md.
export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', async (_req, res) => {
    let database = 'down';
    try {
      await getPool().query('SELECT 1');
      database = 'ok';
    } catch (_) {
      database = 'down';
    }
    res.status(200).json({ status: 'ok', database });
  });

  return app;
}

// Hanya dengarkan port bila dijalankan langsung (bukan saat di-import test).
const isMain = process.argv[1] && process.argv[1].endsWith('server.js');
if (isMain) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Backend jalan di http://localhost:${config.port} (TZ bisnis: ${config.businessTz})`);
  });
}
