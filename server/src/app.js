import cors from 'cors';
import express from 'express';
import { parseAllowedOrigins } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import boardRoutes from './routes/board.routes.js';
import counterRoutes from './routes/counter.routes.js';
import healthRoutes from './routes/health.routes.js';
import locationRoutes from './routes/location.routes.js';
import serviceRoutes from './routes/service.routes.js';
import serviceDayRoutes from './routes/serviceDay.routes.js';
import staffRoutes from './routes/staff.routes.js';
import ticketRoutes from './routes/ticket.routes.js';
import usersRoutes from './routes/users.routes.js';
import { AppError, formatErrorResponse } from './utils/errors.js';

export function createApp({ clientOrigin }) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: parseAllowedOrigins(clientOrigin),
      credentials: true,
    })
  );
  app.use(express.json());

  app.get('/', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'flowguard-server',
      health: '/api/v1/health',
    });
  });

  app.use('/api/v1/health', healthRoutes);
  app.use('/api/v1/board', boardRoutes);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/staff', staffRoutes);
  app.use('/api/v1/location', locationRoutes);
  app.use('/api/v1/services', serviceRoutes);
  app.use('/api/v1/counters', counterRoutes);
  app.use('/api/v1/service-days', serviceDayRoutes);
  app.use('/api/v1/tickets', ticketRoutes);
  app.use('/api/v1/users', usersRoutes);

  app.use((_req, res) => {
    res.status(404).json(formatErrorResponse('NOT_FOUND', 'Not found'));
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res
        .status(err.statusCode)
        .json(formatErrorResponse(err.code, err.message, err.details));
    }

    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res
        .status(400)
        .json(formatErrorResponse('INVALID_JSON', 'Invalid JSON request body'));
    }

    console.error('[server] Unhandled error:', err);
    return res
      .status(500)
      .json(formatErrorResponse('INTERNAL_ERROR', 'Internal server error'));
  });

  return app;
}
