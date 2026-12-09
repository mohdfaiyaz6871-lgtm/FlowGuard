import jwt from 'jsonwebtoken';
import { getJwtConfig } from '../config/env.js';
import { User } from '../models/index.js';
import { AppError } from '../utils/errors.js';

export function signAccessToken(user) {
  const { secret, expiresIn } = getJwtConfig();
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    secret,
    { expiresIn }
  );
}

export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }

    const { secret } = getJwtConfig();
    let payload;
    try {
      payload = jwt.verify(token, secret);
    } catch (err) {
      if (err?.name === 'TokenExpiredError') {
        throw new AppError(401, 'TOKEN_EXPIRED', 'Authentication token has expired');
      }
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');
    }

    if (!payload?.sub) {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authenticated user no longer exists');
    }

    if (!user.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'User account is inactive');
    }

    req.user = user;
    req.auth = {
      userId: user._id.toString(),
      role: user.role,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource')
      );
    }

    return next();
  };
}
