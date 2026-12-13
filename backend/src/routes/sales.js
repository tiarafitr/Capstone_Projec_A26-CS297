import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  previewSale,
  createSale,
  confirmPayment,
  cancelSale,
  listSales,
  getSale,
} from '../services/sales.js';

const router = Router();
router.use(authenticate);

// Pemilik & penjaga sama-sama boleh membuat/melihat penjualan
// (penjaga dibatasi ke miliknya sendiri oleh service).

// POST /sales/preview — hitung tanpa menyimpan.
router.post('/preview', async (req, res, next) => {
  try {
    const result = await previewSale({ items: (req.body || {}).items });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

// POST /sales — buat transaksi (1 langkah / 2 langkah).
router.post('/', async (req, res, next) => {
  try {
    const body = req.body || {};
    const idempotencyKey = req.get('Idempotency-Key') || body.idempotency_key || null;
    const result = await createSale({
      items: body.items,
      payment_method: body.payment_method,
      amount_paid: body.amount_paid,
      confirm_payment: body.confirm_payment,
      actor: req.user,
      idempotencyKey,
    });
    res.status(201).json({
      data: result.sale,
      meta: { replayed: result.replayed, stock_updates: result.stock_updates },
    });
  } catch (err) {
    next(err);
  }
});

// GET /sales
router.get('/', async (req, res, next) => {
  try {
    const items = await listSales({
      actor: req.user,
      status: req.query.status,
      from: req.query.from,
      to: req.query.to,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    res.json({ data: items });
  } catch (err) {
    next(err);
  }
});

// GET /sales/:id
router.get('/:id', async (req, res, next) => {
  try {
    res.json({ data: await getSale(req.params.id, { actor: req.user }) });
  } catch (err) {
    next(err);
  }
});

// POST /sales/:id/confirm-payment
router.post('/:id/confirm-payment', async (req, res, next) => {
  try {
    const result = await confirmPayment(req.params.id, {
      amount_paid: (req.body || {}).amount_paid,
      actor: req.user,
    });
    res.json({
      data: result.sale,
      meta: { replayed: result.replayed, stock_updates: result.stock_updates },
    });
  } catch (err) {
    next(err);
  }
});

// POST /sales/:id/cancel — hanya pending.
router.post('/:id/cancel', async (req, res, next) => {
  try {
    const sale = await cancelSale(req.params.id, {
      reason: (req.body || {}).reason,
      actor: req.user,
    });
    res.json({ data: sale });
  } catch (err) {
    next(err);
  }
});

export default router;
