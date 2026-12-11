import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Counter, Service, ServiceDay, User } from '../models/index.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { getLocalDateForTimezone, resolveLocation } from '../utils/location.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireRole('super_admin', 'admin'),
  async (req, res, next) => {
    try {
      const location = await resolveLocation(req.user);
      const [usersCount, servicesCount, countersCount, serviceDaysCount] =
        await Promise.all([
          User.countDocuments({
            $or: [{ locationId: location._id }, { locationId: null }],
          }),
          Service.countDocuments({ locationId: location._id }),
          Counter.countDocuments({ locationId: location._id }),
          ServiceDay.countDocuments({ locationId: location._id }),
        ]);

      res.status(200).json({
        location,
        stats: {
          usersCount,
          servicesCount,
          countersCount,
          serviceDaysCount,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch('/', requireRole('super_admin'), async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Request body must be a JSON object'
      );
    }

    const location = await resolveLocation(req.user);
    const update = {};
    const details = [];

    if (req.body.name !== undefined) {
      const name =
        typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (!name) {
        details.push({ field: 'name', message: 'Location name cannot be empty' });
      } else {
        update.name = name;
      }
    }

    if (req.body.timezone !== undefined) {
      const timezone =
        typeof req.body.timezone === 'string' ? req.body.timezone.trim() : '';
      if (!timezone) {
        details.push({ field: 'timezone', message: 'Timezone cannot be empty' });
      } else {
        try {
          getLocalDateForTimezone(timezone);
          update.timezone = timezone;
        } catch {
          details.push({
            field: 'timezone',
            message: `Invalid IANA timezone: ${timezone}`,
          });
        }
      }
    }

    if (details.length > 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid location update input',
        details
      );
    }

    if (Object.keys(update).length === 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'At least one valid location field is required'
      );
    }

    Object.assign(location, update);
    await location.save();

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'location:updated',
      staffPayload: { name: location.name, timezone: location.timezone },
      updateBoard: true,
    });

    res.status(200).json({ location });
  } catch (err) {
    next(err);
  }
});

export default router;
