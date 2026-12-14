import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { getPool } from './db.js';
import authRouter from './routes/auth.js';
import usersRouter from './routes/users.js';
import productsRouter from './routes/products.js';
import categoriesRouter from './routes/categories.js';
import stockRouter from './routes/stock.js';
import salesRouter from './routes/sales.js';
import receiptsRouter from './routes/receipts.js';
import dashboardRouter from './routes/dashboard.js';
import reportsRouter from './routes/reports.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '2mb' }));

  // /health (tanpa prefix /api/v1)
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

  const api = express.Router();
  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/products', productsRouter);
  api.use('/categories', categoriesRouter);
  api.use('/stock', stockRouter);
  api.use('/sales', salesRouter);
  api.use('/receipts', receiptsRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/reports', reportsRouter);
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
