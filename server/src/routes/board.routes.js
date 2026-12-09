import { Router } from 'express';
import { getPublicBoardSnapshot } from '../services/publicBoard.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const snapshot = await getPublicBoardSnapshot();
    res.status(200).json(snapshot);
  } catch (err) {
    next(err);
  }
});

export default router;
