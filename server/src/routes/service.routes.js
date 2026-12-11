import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Counter, Service, Ticket } from '../models/index.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { resolveLocation } from '../utils/location.js';

const router = Router();

router.use(requireAuth);

function assertObjectId(id, label = 'ID') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${label}`);
  }
}

function validateServiceInput(body, { partial = false } = {}) {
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
      details.push({ field: 'name', message: 'Service name is required' });
    } else {
      update.name = name;
    }
  }

  if (!partial || body.prefix !== undefined) {
    const prefix =
      typeof body.prefix === 'string' ? body.prefix.trim().toUpperCase() : '';
    if (!prefix || prefix.length > 4) {
      details.push({
        field: 'prefix',
        message: 'Prefix must be 1 to 4 characters',
      });
    } else {
      update.prefix = prefix;
    }
  }

  if (!partial || body.averageDurationMinutes !== undefined) {
    const duration = Number(body.averageDurationMinutes);
    if (!Number.isFinite(duration) || duration < 1) {
      details.push({
        field: 'averageDurationMinutes',
        message: 'Average duration must be at least 1 minute',
      });
    } else {
      update.averageDurationMinutes = Math.round(duration);
    }
  }

  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      details.push({
        field: 'isActive',
        message: 'isActive must be a boolean',
      });
    } else {
      update.isActive = body.isActive;
    }
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid service input', details);
  }

  if (partial && Object.keys(update).length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'At least one valid service field is required'
    );
  }

  return update;
}

router.get('/', requireRole('super_admin', 'admin', 'operator'), async (req, res, next) => {
  try {
    const location = await resolveLocation(req.user);
    const filter = { locationId: location._id };
    if (req.query.activeOnly === 'true') {
      filter.isActive = true;
    }

    const services = await Service.find(filter).sort({
      isActive: -1,
      prefix: 1,
      name: 1,
    });

    res.status(200).json({
      location: {
        _id: location._id,
        name: location.name,
        code: location.code,
        timezone: location.timezone,
      },
      services,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    const location = await resolveLocation(req.user);
    const input = validateServiceInput(req.body, { partial: false });

    const service = await Service.create({
      ...input,
      locationId: location._id,
    });

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'service:updated',
      staffPayload: { action: 'created', prefix: service.prefix },
      updateBoard: false,
    });

    res.status(201).json({ service });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError(
          409,
          'DUPLICATE_SERVICE',
          'A service with that name or prefix already exists'
        )
      );
    }
    return next(err);
  }
});

router.patch('/:id', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    assertObjectId(req.params.id, 'service ID');
    const location = await resolveLocation(req.user);
    const update = validateServiceInput(req.body, { partial: true });

    const service = await Service.findOneAndUpdate(
      { _id: req.params.id, locationId: location._id },
      { $set: update },
      { new: true, runValidators: true }
    );

    if (!service) {
      throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found');
    }

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'service:updated',
      staffPayload: { action: 'updated', prefix: service.prefix },
      updateBoard: false,
    });

    res.status(200).json({ service });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError(
          409,
          'DUPLICATE_SERVICE',
          'A service with that name or prefix already exists'
        )
      );
    }
    return next(err);
  }
});

router.delete('/:id', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    assertObjectId(req.params.id, 'service ID');
    const location = await resolveLocation(req.user);

    const service = await Service.findOne({
      _id: req.params.id,
      locationId: location._id,
    });

    if (!service) {
      throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found');
    }

    const [referencedByCounter, referencedByTicket] = await Promise.all([
      Counter.exists({ supportedServiceIds: service._id }),
      Ticket.exists({ serviceId: service._id }),
    ]);

    if (referencedByCounter || referencedByTicket) {
      if (service.isActive) {
        service.isActive = false;
        await service.save();
        await emitQueueSyncEvents({
          locationId: location._id,
          locationCode: location.code,
          staffEvent: 'service:updated',
          staffPayload: { action: 'disabled', prefix: service.prefix },
          updateBoard: false,
        });
      }
      return res.status(200).json({
        action: 'disabled',
        service,
      });
    }

    await service.deleteOne();
    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'service:updated',
      staffPayload: { action: 'deleted', prefix: service.prefix },
      updateBoard: false,
    });
    return res.status(200).json({
      action: 'deleted',
      deletedId: service._id,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
