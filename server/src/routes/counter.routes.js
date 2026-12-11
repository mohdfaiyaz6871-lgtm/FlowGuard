import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Counter, Service, Ticket, User } from '../models/index.js';
import {
  ACTIVE_WORKLOAD_STATUSES,
  calculateCounterWorkload,
} from '../services/ticketAllocation.js';
import { callNextTicketForCounter } from '../services/ticketTransitions.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { resolveLocation } from '../utils/location.js';
import { getCurrentServiceDayState } from '../utils/serviceDay.js';

const router = Router();

router.use(requireAuth);

function assertObjectId(id, label = 'ID') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${label}`);
  }
}

function populateCounter(query) {
  return query
    .populate('supportedServiceIds', 'name prefix averageDurationMinutes isActive')
    .populate('assignedOperatorId', 'name email role isActive');
}

async function validateSupportedServices(locationId, serviceIds) {
  if (!Array.isArray(serviceIds)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'supportedServiceIds must be an array'
    );
  }

  const uniqueIds = [...new Set(serviceIds.map(String))];
  for (const id of uniqueIds) {
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Invalid service ID in supportedServiceIds: ${id}`
      );
    }
  }

  if (uniqueIds.length === 0) {
    return [];
  }

  const count = await Service.countDocuments({
    _id: { $in: uniqueIds },
    locationId,
    isActive: true,
  });

  if (count !== uniqueIds.length) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'All supportedServiceIds must refer to active services in this location'
    );
  }

  return uniqueIds;
}

async function validateAssignedOperator(locationId, operatorId) {
  if (operatorId === null) {
    return null;
  }

  if (!mongoose.isValidObjectId(operatorId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid assignedOperatorId');
  }

  const operator = await User.findOne({
    _id: operatorId,
    isActive: true,
    $or: [{ locationId }, { locationId: null }],
  });

  if (!operator) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'assignedOperatorId must refer to an active staff user'
    );
  }

  return operator._id;
}

async function validateCounterInput(body, locationId, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Request body must be a JSON object'
    );
  }

  const update = {};
  const details = [];

  if (!partial || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      details.push({ field: 'name', message: 'Counter name is required' });
    } else {
      update.name = name;
    }
  }

  if (!partial || body.code !== undefined) {
    const code =
      typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!code) {
      details.push({ field: 'code', message: 'Counter code is required' });
    } else {
      update.code = code;
    }
  }

  if (body.status !== undefined) {
    if (body.status !== 'open' && body.status !== 'closed') {
      details.push({
        field: 'status',
        message: 'Status must be open or closed',
      });
    } else {
      update.status = body.status;
    }
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid counter input', details);
  }

  if (body.supportedServiceIds !== undefined) {
    update.supportedServiceIds = await validateSupportedServices(
      locationId,
      body.supportedServiceIds
    );
  }

  if (body.assignedOperatorId !== undefined) {
    update.assignedOperatorId = await validateAssignedOperator(
      locationId,
      body.assignedOperatorId
    );
  }

  if (partial && Object.keys(update).length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'At least one valid counter field is required'
    );
  }

  return update;
}

router.get('/', requireRole('super_admin', 'admin', 'operator'), async (req, res, next) => {
  try {
    const { location, serviceDay } = await getCurrentServiceDayState(req.user);
    const filter = { locationId: location._id };
    if (req.query.status === 'open' || req.query.status === 'closed') {
      filter.status = req.query.status;
    }

    const [counters, services, activeTickets] = await Promise.all([
      populateCounter(Counter.find(filter).sort({ code: 1 })),
      Service.find({ locationId: location._id }).select('averageDurationMinutes'),
      serviceDay
        ? Ticket.find({
            serviceDayId: serviceDay._id,
            status: { $in: ACTIVE_WORKLOAD_STATUSES },
          }).select('counterId serviceId status ticketCode')
        : Promise.resolve([]),
    ]);

    const servicesById = new Map(services.map((s) => [s._id.toString(), s]));
    const ticketsByCounter = new Map();
    for (const t of activeTickets) {
      if (!t.counterId) continue;
      const key = t.counterId.toString();
      if (!ticketsByCounter.has(key)) ticketsByCounter.set(key, []);
      ticketsByCounter.get(key).push(t);
    }

    const enrichedCounters = counters.map((counter) => {
      const cTickets = ticketsByCounter.get(counter._id.toString()) || [];
      const { workloadMinutes, waitingCount } = calculateCounterWorkload(
        cTickets,
        servicesById
      );
      const currentTicket = cTickets.find(
        (t) => t.status === 'serving' || t.status === 'called'
      );

      return {
        ...counter.toJSON(),
        workloadMinutes: Math.ceil(workloadMinutes),
        waitingCount,
        activeTicketCount: cTickets.length,
        currentTicket: currentTicket
          ? { ticketCode: currentTicket.ticketCode, status: currentTicket.status }
          : null,
      };
    });

    res.status(200).json({
      location: {
        _id: location._id,
        name: location.name,
        code: location.code,
        timezone: location.timezone,
      },
      counters: enrichedCounters,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    const location = await resolveLocation(req.user);
    const input = await validateCounterInput(req.body, location._id, {
      partial: false,
    });

    const created = await Counter.create({
      ...input,
      locationId: location._id,
    });

    const counter = await populateCounter(Counter.findById(created._id));
    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'counter:updated',
      staffPayload: { action: 'created', counterCode: counter.code },
      updateBoard: true,
    });
    res.status(201).json({ counter });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError(
          409,
          'DUPLICATE_COUNTER',
          'A counter with that code already exists'
        )
      );
    }
    return next(err);
  }
});

router.patch('/:id', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    assertObjectId(req.params.id, 'counter ID');
    const location = await resolveLocation(req.user);
    const update = await validateCounterInput(req.body, location._id, {
      partial: true,
    });

    const counter = await populateCounter(
      Counter.findOneAndUpdate(
        { _id: req.params.id, locationId: location._id },
        { $set: update },
        { new: true, runValidators: true }
      )
    );

    if (!counter) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found');
    }

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'counter:updated',
      staffPayload: { action: 'updated', counterCode: counter.code },
      updateBoard: true,
    });
    res.status(200).json({ counter });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError(
          409,
          'DUPLICATE_COUNTER',
          'A counter with that code already exists'
        )
      );
    }
    return next(err);
  }
});

router.patch(
  '/:id/availability',
  requireRole('super_admin', 'admin', 'operator'),
  async (req, res, next) => {
    try {
      assertObjectId(req.params.id, 'counter ID');
      if (
        !req.body ||
        typeof req.body !== 'object' ||
        (req.body.status !== 'open' && req.body.status !== 'closed')
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'status must be "open" or "closed"'
        );
      }

      const location = await resolveLocation(req.user);
      const counter = await Counter.findOne({
        _id: req.params.id,
        locationId: location._id,
      });

      if (!counter) {
        throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found');
      }

      if (
        req.user.role === 'operator' &&
        counter.assignedOperatorId &&
        !counter.assignedOperatorId.equals(req.user._id)
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You are not permitted to change availability for this counter'
        );
      }

      counter.status = req.body.status;
      await counter.save();

      await emitQueueSyncEvents({
        locationId: location._id,
        locationCode: location.code,
        staffEvent: 'counter:updated',
        staffPayload: { action: 'availability', counterCode: counter.code },
        updateBoard: true,
      });

      const populated = await populateCounter(Counter.findById(counter._id));
      res.status(200).json({ counter: populated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/call-next',
  requireRole('super_admin', 'admin', 'operator'),
  async (req, res, next) => {
    try {
      const ticket = await callNextTicketForCounter({
        counterId: req.params.id,
        actor: req.user,
      });
      res.status(200).json({ ticket });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    assertObjectId(req.params.id, 'counter ID');
    const location = await resolveLocation(req.user);

    const counter = await Counter.findOne({
      _id: req.params.id,
      locationId: location._id,
    });

    if (!counter) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found');
    }

    const referencedByTicket = await Ticket.exists({ counterId: counter._id });
    if (referencedByTicket || counter.assignedOperatorId) {
      if (counter.status !== 'closed') {
        counter.status = 'closed';
        await counter.save();
        await emitQueueSyncEvents({
          locationId: location._id,
          locationCode: location.code,
          staffEvent: 'counter:updated',
          staffPayload: { action: 'closed', counterCode: counter.code },
          updateBoard: true,
        });
      }
      const populated = await populateCounter(Counter.findById(counter._id));
      return res.status(200).json({
        action: 'closed',
        counter: populated,
      });
    }

    await counter.deleteOne();
    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'counter:updated',
      staffPayload: { action: 'deleted', counterCode: counter.code },
      updateBoard: true,
    });
    return res.status(200).json({
      action: 'deleted',
      deletedId: counter._id,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
