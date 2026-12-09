import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/operator', requireRole('admin', 'operator'), (req, res) => {
  res.status(200).json({
    ok: true,
    area: 'operator',
    user: req.user.toJSON(),
  });
});

router.get('/admin', requireRole('admin'), (req, res) => {
  res.status(200).json({
    ok: true,
    area: 'admin',
    user: req.user.toJSON(),
  });
});

export default router;
