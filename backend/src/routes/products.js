import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/auth.js';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deactivateProduct,
} from '../services/products.js';

const router = Router();

// Semua endpoint produk butuh login.
router.use(authenticate);

function isOwner(req) {
  return req.user.role === 'owner';
}

// GET /products — pemilik & penjaga. Penjaga: tanpa buy_price.
router.get('/', async (req, res, next) => {
  try {
    const owner = isOwner(req);
    const items = await listProducts({
      includeBuyPrice: owner,
      includeInactive: owner && String(req.query.include_inactive) === 'true',
      search: req.query.search,
      category_id: req.query.category_id,
      status: req.query.status,
    });
    res.json({ data: items });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const product = await getProduct(req.params.id, { includeBuyPrice: isOwner(req) });
    res.json({ data: product });
  } catch (err) {
    next(err);
  }
});

// Mutasi barang: HANYA pemilik.
router.post('/', requireRole('owner'), async (req, res, next) => {
  try {
    const { product, warnings, initialMovement } = await createProduct(req.body || {}, req.user.id);
    res.status(201).json({
      data: product,
      meta: {
        warnings,
        initial_stock_movement: initialMovement
          ? {
              id: initialMovement.id,
              quantity: initialMovement.quantity,
              stock_before: initialMovement.stock_before,
              stock_after: initialMovement.stock_after,
            }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole('owner'), async (req, res, next) => {
  try {
    const { product, warnings } = await updateProduct(req.params.id, req.body || {});
    res.json({ data: product, meta: { warnings } });
  } catch (err) {
    next(err);
  }
});

// DELETE = nonaktifkan (bukan hapus fisik).
router.delete('/:id', requireRole('owner'), async (req, res, next) => {
  try {
    const result = await deactivateProduct(req.params.id);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
