import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Service, Ticket } from '../models/index.js';
import {
  createAllocatedTicket,
  getTicketQueueSnapshot,
} from '../services/ticketAllocation.js';
import {
  populateTicketQuery,
  transitionTicket,
} from '../services/ticketTransitions.js';
import { AppError } from '../utils/errors.js';
import { getCurrentServiceDayState } from '../utils/serviceDay.js';

const router = Router();

const VALID_TICKET_STATUSES = [
  'waiting',
  'called',
  'serving',
  'completed',
  'cancelled',
  'no_show',
];

router.get('/options', async (_req, res, next) => {
  try {
    const { location, localDate, isOpen } = await getCurrentServiceDayState();
    const services = await Service.find({
      locationId: location._id,
      isActive: true,
    })
      .select('name prefix averageDurationMinutes')
      .sort({ prefix: 1, name: 1 });

    res.status(200).json({
      location: {
        _id: location._id,
        name: location.name,
        code: location.code,
        timezone: location.timezone,
      },
      localDate,
      isOpen,
      services,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Request body must be a JSON object'
      );
    }

    const { serviceId } = req.body;
    const { ticket, queuePosition, ticketsAhead } = await createAllocatedTicket({
      serviceId,
    });

    res.status(201).json({
      ticket,
      queuePosition,
      ticketsAhead,
      estimateNote: 'Estimated wait times are approximate.',
    });
  } catch (err) {
    next(err);
  }
});

router.get('/public/:token', async (req, res, next) => {
  try {
    const token = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!token) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Ticket token is required');
    }

    const ticket = await Ticket.findOne({ publicToken: token })
      .populate('serviceId', 'name prefix averageDurationMinutes')
      .populate('counterId', 'name code status')
      .populate('serviceDayId', 'localDate status');

    if (!ticket) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
    }

    const queueSnapshot = await getTicketQueueSnapshot(ticket);

    res.status(200).json({
      ticket,
      queuePosition: queueSnapshot.queuePosition,
      ticketsAhead: queueSnapshot.ticketsAhead,
      liveEstimatedWaitMinutes: queueSnapshot.estimatedWaitMinutes,
      estimateNote: 'Estimated wait times are approximate.',
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/',
  requireAuth,
  requireRole('super_admin', 'admin', 'operator'),
  async (req, res, next) => {
    try {
      const { location, localDate, serviceDay } =
        await getCurrentServiceDayState(req.user);

      const filter = { locationId: location._id };

      if (req.query.serviceDayId) {
        if (!mongoose.isValidObjectId(req.query.serviceDayId)) {
          throw new AppError(400, 'INVALID_ID', 'Invalid serviceDayId');
        }
        filter.serviceDayId = req.query.serviceDayId;
      } else if (serviceDay) {
        filter.serviceDayId = serviceDay._id;
      } else {
        return res.status(200).json({
          localDate,
          serviceDay: null,
          tickets: [],
        });
      }

      if (req.query.status) {
        if (!VALID_TICKET_STATUSES.includes(req.query.status)) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid ticket status filter');
        }
        filter.status = req.query.status;
      }

      if (req.query.counterId) {
        if (!mongoose.isValidObjectId(req.query.counterId)) {
          throw new AppError(400, 'INVALID_ID', 'Invalid counterId');
        }
        filter.counterId = req.query.counterId;
      }

      if (req.query.serviceId) {
        if (!mongoose.isValidObjectId(req.query.serviceId)) {
          throw new AppError(400, 'INVALID_ID', 'Invalid serviceId');
        }
        filter.serviceId = req.query.serviceId;
      }

      const tickets = await populateTicketQuery(
        Ticket.find(filter).sort({ sequenceNumber: 1 })
      );

      return res.status(200).json({
        localDate,
        serviceDay,
        tickets,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.get(
  '/:id',
  requireAuth,
  requireRole('super_admin', 'admin', 'operator'),
  async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid ticket ID');
      }

      const ticket = await populateTicketQuery(Ticket.findById(req.params.id));
      if (!ticket) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }

      res.status(200).json({ ticket });
    } catch (err) {
      next(err);
    }
  }
);

const ACTION_ROUTES = [
  { path: '/:id/call', action: 'call' },
  { path: '/:id/start-serving', action: 'start_serving' },
  { path: '/:id/complete', action: 'complete' },
  { path: '/:id/skip', action: 'skip' },
  { path: '/:id/cancel', action: 'cancel' },
];

for (const { path, action } of ACTION_ROUTES) {
  router.post(
    path,
    requireAuth,
    requireRole('super_admin', 'admin', 'operator'),
    async (req, res, next) => {
      try {
        const ticket = await transitionTicket({
          ticketId: req.params.id,
          action,
          actor: req.user,
        });
        res.status(200).json({ ticket });
      } catch (err) {
        next(err);
      }
    }
  );
}

export default router;
