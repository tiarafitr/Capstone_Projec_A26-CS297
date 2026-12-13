import { createApp } from './app.js';
import { config } from './config.js';

// Hanya dengarkan port bila dijalankan langsung (bukan saat di-import test).
const isMain = process.argv[1] && process.argv[1].endsWith('server.js');
if (isMain) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Backend jalan di http://localhost:${config.port} (TZ bisnis: ${config.businessTz})`);
  });
}
