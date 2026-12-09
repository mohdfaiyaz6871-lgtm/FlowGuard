import { Router } from 'express';
import { requireAuth, signAccessToken } from '../middleware/auth.js';
import { User } from '../models/index.js';
import { AppError } from '../utils/errors.js';

const router = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLoginBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const details = [];

  if (!email) {
    details.push({ field: 'email', message: 'Email is required' });
  } else if (!EMAIL_PATTERN.test(email)) {
    details.push({ field: 'email', message: 'Email must be a valid email address' });
  }

  if (!password) {
    details.push({ field: 'password', message: 'Password is required' });
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid login input', details);
  }

  return { email, password };
}

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = validateLoginBody(req.body);

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!user.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'User account is inactive');
    }

    const token = signAccessToken(user);

    res.status(200).json({
      token,
      user: user.toJSON(),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.status(200).json({
    user: req.user.toJSON(),
  });
});

export default router;
