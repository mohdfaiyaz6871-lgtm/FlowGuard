import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { User } from '../models/index.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { resolveLocation } from '../utils/location.js';

const router = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = ['super_admin', 'admin', 'operator'];

router.use(requireAuth, requireRole('super_admin', 'admin'));

function assertObjectId(id, label = 'user ID') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${label}`);
  }
}

function normalizeRole(roleInput) {
  if (typeof roleInput !== 'string') return '';
  const trimmed = roleInput.trim().toLowerCase();
  if (trimmed === 'staff') return 'operator';
  return trimmed;
}

function validateCreateUser(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Request body must be a JSON object'
    );
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const role = normalizeRole(body.role ?? 'operator');
  const isActive = body.isActive === undefined ? true : body.isActive;
  const details = [];

  if (!name) {
    details.push({ field: 'name', message: 'Name is required' });
  }
  if (!email || !EMAIL_PATTERN.test(email)) {
    details.push({ field: 'email', message: 'A valid email is required' });
  }
  if (!password || password.length < 8) {
    details.push({
      field: 'password',
      message: 'Password must be at least 8 characters',
    });
  }
  if (!ALLOWED_ROLES.includes(role)) {
    details.push({
      field: 'role',
      message: 'Role must be super_admin, admin, or operator',
    });
  }
  if (typeof isActive !== 'boolean') {
    details.push({ field: 'isActive', message: 'isActive must be a boolean' });
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid staff account input', details);
  }

  return { name, email, password, role, isActive };
}

function validateUpdateUser(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Request body must be a JSON object'
    );
  }

  const update = {};
  const details = [];

  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      details.push({ field: 'name', message: 'Name cannot be empty' });
    } else {
      update.name = name;
    }
  }

  if (body.role !== undefined) {
    const role = normalizeRole(body.role);
    if (!ALLOWED_ROLES.includes(role)) {
      details.push({
        field: 'role',
        message: 'Role must be super_admin, admin, or operator',
      });
    } else {
      update.role = role;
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

  let newPassword = null;
  if (body.password !== undefined && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 8) {
      details.push({
        field: 'password',
        message: 'Password must be at least 8 characters',
      });
    } else {
      newPassword = body.password;
    }
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid staff update input', details);
  }

  if (Object.keys(update).length === 0 && !newPassword) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'At least one valid field is required'
    );
  }

  return { update, newPassword };
}

router.get('/', async (req, res, next) => {
  try {
    const location = await resolveLocation(req.user);
    const filter = {
      $or: [{ locationId: location._id }, { locationId: null }],
    };

    if (req.user.role === 'admin') {
      filter.role = { $ne: 'super_admin' };
    }

    const users = await User.find(filter).sort({ role: 1, name: 1 });

    res.status(200).json({ users });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const location = await resolveLocation(req.user);
    const { name, email, password, role, isActive } = validateCreateUser(
      req.body
    );

    if (req.user.role !== 'super_admin' && role !== 'operator') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only a Super Admin can create Admin or Super Admin accounts'
      );
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      locationId: location._id,
      isActive,
    });

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'staff:updated',
      staffPayload: { action: 'created', userId: user._id.toString() },
      updateBoard: false,
    });

    res.status(201).json({ user: user.toJSON() });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError(
          409,
          'DUPLICATE_EMAIL',
          'A staff account with that email already exists'
        )
      );
    }
    return next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    assertObjectId(req.params.id);
    const location = await resolveLocation(req.user);
    const { update, newPassword } = validateUpdateUser(req.body);

    const targetUser = await User.findOne({
      _id: req.params.id,
      $or: [{ locationId: location._id }, { locationId: null }],
    });

    if (!targetUser) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Staff account not found');
    }

    if (req.user.role !== 'super_admin') {
      if (targetUser.role !== 'operator') {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only a Super Admin can modify Admin or Super Admin accounts'
        );
      }
      if (update.role && update.role !== 'operator') {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only a Super Admin can promote accounts to Admin or Super Admin'
        );
      }
    }

    const isSelf = targetUser._id.equals(req.user._id);
    if (
      isSelf &&
      ((update.role && update.role !== targetUser.role) ||
        update.isActive === false)
    ) {
      throw new AppError(
        409,
        'CANNOT_MODIFY_OWN_PRIVILEGES',
        'You cannot demote or deactivate your own account'
      );
    }

    const wouldStopBeingActiveSuperAdmin =
      targetUser.role === 'super_admin' &&
      targetUser.isActive &&
      ((update.role && update.role !== 'super_admin') ||
        update.isActive === false);

    if (wouldStopBeingActiveSuperAdmin) {
      const otherActiveSuperAdmins = await User.countDocuments({
        _id: { $ne: targetUser._id },
        role: 'super_admin',
        isActive: true,
      });
      if (otherActiveSuperAdmins === 0) {
        throw new AppError(
          409,
          'LAST_SUPER_ADMIN_REQUIRED',
          'At least one active Super Admin account is required'
        );
      }
    }

    Object.assign(targetUser, update);
    if (newPassword) {
      targetUser.passwordHash = await User.hashPassword(newPassword);
    }

    await targetUser.save();

    await emitQueueSyncEvents({
      locationId: location._id,
      locationCode: location.code,
      staffEvent: 'staff:updated',
      staffPayload: { action: 'updated', userId: targetUser._id.toString() },
      updateBoard: false,
    });

    res.status(200).json({ user: targetUser.toJSON() });
  } catch (err) {
    next(err);
  }
});

export default router;
