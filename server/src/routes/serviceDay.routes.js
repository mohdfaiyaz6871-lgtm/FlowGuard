import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ServiceDay } from '../models/index.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { getCurrentServiceDayState } from '../utils/serviceDay.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/current',
  requireRole('super_admin', 'admin', 'operator'),
  async (req, res, next) => {
    try {
      const { location, localDate, serviceDay, isOpen } =
        await getCurrentServiceDayState(req.user);

      res.status(200).json({
        location: {
          _id: location._id,
          name: location.name,
          code: location.code,
          timezone: location.timezone,
        },
        localDate,
        isOpen,
        serviceDay,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/open', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    const { location, localDate, serviceDay } = await getCurrentServiceDayState(
      req.user
    );

    if (serviceDay) {
      if (serviceDay.status === 'open') {
        throw new AppError(
          409,
          'DUPLICATE_SERVICE_DAY',
          `Service day for ${localDate} is already open`
        );
      }

      serviceDay.status = 'open';
      serviceDay.closedAt = null;
      if (!serviceDay.openedAt) {
        serviceDay.openedAt = new Date();
      }
      await serviceDay.save();

      await emitQueueSyncEvents({
        locationId: location._id,
        locationCode: location.code,
        staffEvent: 'serviceDay:updated',
        staffPayload: { action: 'reopened', localDate },
        updateBoard: true,
      });

      return res.status(200).json({
        location: {
          _id: location._id,
          name: location.name,
          code: location.code,
          timezone: location.timezone,
        },
        localDate,
        isOpen: true,
        serviceDay,
      });
    }

    const created = await ServiceDay.create({
      locationId: location._id,
      localDate,
      status: 'open',
      lastSequence: 0,
      openedAt: new Date(),
    });

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'serviceDay:updated',
      staffPayload: { action: 'opened', localDate },
      updateBoard: true,
    });

    res.status(201).json({
      location: {
        _id: location._id,
        name: location.name,
        code: location.code,
        timezone: location.timezone,
      },
      localDate,
      isOpen: true,
      serviceDay: created,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError(
          409,
          'DUPLICATE_SERVICE_DAY',
          'A service day for today already exists'
        )
      );
    }
    return next(err);
  }
});

router.post('/close', requireRole('super_admin', 'admin'), async (req, res, next) => {
  try {
    const { location, localDate, serviceDay } = await getCurrentServiceDayState(
      req.user
    );

    if (!serviceDay || serviceDay.status !== 'open') {
      throw new AppError(
        409,
        'SERVICE_DAY_NOT_OPEN',
        `No open service day found for ${localDate}`
      );
    }

    serviceDay.status = 'closed';
    serviceDay.closedAt = new Date();
    await serviceDay.save();

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'serviceDay:updated',
      staffPayload: { action: 'closed', localDate },
      updateBoard: true,
    });

    res.status(200).json({
      location: {
        _id: location._id,
        name: location.name,
        code: location.code,
        timezone: location.timezone,
      },
      localDate,
      isOpen: false,
      serviceDay,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
