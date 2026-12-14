import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { getDashboard } from '../services/dashboard.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    res.json({ data: await getDashboard({ actor: req.user }) });
  } catch (err) {
    next(err);
  }
});

export default router;
