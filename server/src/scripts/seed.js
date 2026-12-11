import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import {
  Counter,
  Location,
  Service,
  ServiceDay,
  Ticket,
  User,
} from '../models/index.js';
import { getLocalDateForTimezone } from '../utils/location.js';

dotenv.config({ path: path.resolve(import.meta.dirname, '../../.env') });

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/flowguard';

const SUPERADMIN_EMAIL =
  process.env.SEED_SUPERADMIN_EMAIL || 'superadmin@flowguard.local';
const SUPERADMIN_PASSWORD =
  process.env.SEED_SUPERADMIN_PASSWORD || 'SuperAdmin1234!';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@flowguard.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin1234!';
const OPERATOR_EMAIL =
  process.env.SEED_OPERATOR_EMAIL || 'operator@flowguard.local';
const OPERATOR_PASSWORD =
  process.env.SEED_OPERATOR_PASSWORD || 'Operator1234!';

function isLocalMongoUri(uri) {
  return /^mongodb:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(uri.trim());
}

async function seed() {
  const args = new Set(process.argv.slice(2));
  const shouldReset = args.has('--reset');
  const forceReset = args.has('--force');

  if (
    shouldReset &&
    (process.env.NODE_ENV === 'production' || !isLocalMongoUri(MONGODB_URI)) &&
    !forceReset
  ) {
    throw new Error(
      'Refusing demo reset on production or non-local MONGODB_URI without --force.'
    );
  }

  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  console.log('[seed] Connected to MongoDB');

  await Promise.all([
    Location.createIndexes(),
    Service.createIndexes(),
    Counter.createIndexes(),
    User.createIndexes(),
    ServiceDay.createIndexes(),
    Ticket.createIndexes(),
  ]);

  const location = await Location.findOneAndUpdate(
    { code: 'MAIN' },
    {
      $set: {
        name: 'FlowGuard Main Branch',
        code: 'MAIN',
        timezone: process.env.LOCATION_TIMEZONE || 'UTC',
        isActive: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  const serviceDefinitions = [
    { name: 'General Inquiry', prefix: 'G', averageDurationMinutes: 8 },
    { name: 'Account Services', prefix: 'A', averageDurationMinutes: 15 },
    { name: 'Document Verification', prefix: 'D', averageDurationMinutes: 12 },
  ];

  const services = [];
  for (const def of serviceDefinitions) {
    const service = await Service.findOneAndUpdate(
      { locationId: location._id, prefix: def.prefix },
      {
        $set: {
          locationId: location._id,
          name: def.name,
          prefix: def.prefix,
          averageDurationMinutes: def.averageDurationMinutes,
          isActive: true,
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    services.push(service);
  }

  const [generalService, accountService, documentService] = services;

  const [superAdminHash, adminHash, operatorHash] = await Promise.all([
    User.hashPassword(SUPERADMIN_PASSWORD),
    User.hashPassword(ADMIN_PASSWORD),
    User.hashPassword(OPERATOR_PASSWORD),
  ]);

  const superAdmin = await User.findOneAndUpdate(
    { email: SUPERADMIN_EMAIL.toLowerCase() },
    {
      $set: {
        name: 'FlowGuard Super Admin',
        email: SUPERADMIN_EMAIL.toLowerCase(),
        passwordHash: superAdminHash,
        role: 'super_admin',
        locationId: location._id,
        isActive: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  const admin = await User.findOneAndUpdate(
    { email: ADMIN_EMAIL.toLowerCase() },
    {
      $set: {
        name: 'FlowGuard Admin',
        email: ADMIN_EMAIL.toLowerCase(),
        passwordHash: adminHash,
        role: 'admin',
        locationId: location._id,
        isActive: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  const operator = await User.findOneAndUpdate(
    { email: OPERATOR_EMAIL.toLowerCase() },
    {
      $set: {
        name: 'FlowGuard Operator',
        email: OPERATOR_EMAIL.toLowerCase(),
        passwordHash: operatorHash,
        role: 'operator',
        locationId: location._id,
        isActive: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  const now = Date.now();
  const c1LastAssigned = new Date(now - 3 * 60_000);
  const c2LastAssigned = new Date(now - 5 * 60_000);

  const counterDefinitions = [
    {
      code: 'C1',
      name: 'Counter 1',
      status: 'open',
      supportedServiceIds: [generalService._id, accountService._id],
      assignedOperatorId: operator._id,
      lastAssignedAt: shouldReset ? c1LastAssigned : undefined,
    },
    {
      code: 'C2',
      name: 'Counter 2',
      status: 'open',
      supportedServiceIds: [accountService._id, documentService._id],
      assignedOperatorId: null,
      lastAssignedAt: shouldReset ? c2LastAssigned : undefined,
    },
    {
      code: 'C3',
      name: 'Counter 3',
      status: 'closed',
      supportedServiceIds: [
        generalService._id,
        accountService._id,
        documentService._id,
      ],
      assignedOperatorId: null,
      lastAssignedAt: shouldReset ? null : undefined,
    },
  ];

  const counters = [];
  for (const def of counterDefinitions) {
    const setFields = {
      locationId: location._id,
      code: def.code,
      name: def.name,
      status: def.status,
      supportedServiceIds: def.supportedServiceIds,
      assignedOperatorId: def.assignedOperatorId,
    };
    if (def.lastAssignedAt !== undefined) {
      setFields.lastAssignedAt = def.lastAssignedAt;
    }

    const counter = await Counter.findOneAndUpdate(
      { locationId: location._id, code: def.code },
      { $set: setFields },
      { upsert: true, new: true, runValidators: true }
    );
    counters.push(counter);
  }

  const [counter1, counter2] = counters;
  const localDate = getLocalDateForTimezone(location.timezone);

  if (shouldReset) {
    const [deletedTickets, deletedDays] = await Promise.all([
      Ticket.deleteMany({ locationId: location._id }),
      ServiceDay.deleteMany({ locationId: location._id }),
    ]);
    console.log('[seed] Demo reset cleared:', {
      tickets: deletedTickets.deletedCount,
      serviceDays: deletedDays.deletedCount,
    });
  }

  let serviceDay = await ServiceDay.findOne({
    locationId: location._id,
    localDate,
  });

  if (!serviceDay) {
    serviceDay = await ServiceDay.create({
      locationId: location._id,
      localDate,
      status: 'open',
      lastSequence: 0,
      openedAt: new Date(now - 20 * 60_000),
    });
  }

  const existingTicketCount = await Ticket.countDocuments({
    serviceDayId: serviceDay._id,
  });

  let seededTickets = [];
  if (existingTicketCount === 0) {
    const demoTickets = [
      {
        locationId: location._id,
        serviceDayId: serviceDay._id,
        serviceId: generalService._id,
        sequenceNumber: 1,
        ticketCode: 'G-001',
        publicToken: crypto.randomBytes(16).toString('hex'),
        status: 'completed',
        counterId: counter1._id,
        operatorId: operator._id,
        lastActionBy: operator._id,
        estimatedWaitMinutes: 0,
        calledAt: new Date(now - 18 * 60_000),
        servingStartedAt: new Date(now - 17 * 60_000),
        completedAt: new Date(now - 10 * 60_000),
      },
      {
        locationId: location._id,
        serviceDayId: serviceDay._id,
        serviceId: accountService._id,
        sequenceNumber: 2,
        ticketCode: 'A-002',
        publicToken: crypto.randomBytes(16).toString('hex'),
        status: 'serving',
        counterId: counter1._id,
        operatorId: operator._id,
        lastActionBy: operator._id,
        estimatedWaitMinutes: 8,
        calledAt: new Date(now - 7 * 60_000),
        servingStartedAt: new Date(now - 6 * 60_000),
      },
      {
        locationId: location._id,
        serviceDayId: serviceDay._id,
        serviceId: generalService._id,
        sequenceNumber: 3,
        ticketCode: 'G-003',
        publicToken: crypto.randomBytes(16).toString('hex'),
        status: 'waiting',
        counterId: counter1._id,
        estimatedWaitMinutes: 15,
      },
      {
        locationId: location._id,
        serviceDayId: serviceDay._id,
        serviceId: documentService._id,
        sequenceNumber: 4,
        ticketCode: 'D-004',
        publicToken: crypto.randomBytes(16).toString('hex'),
        status: 'called',
        counterId: counter2._id,
        operatorId: admin._id,
        lastActionBy: admin._id,
        estimatedWaitMinutes: 0,
        calledAt: new Date(now - 2 * 60_000),
      },
      {
        locationId: location._id,
        serviceDayId: serviceDay._id,
        serviceId: accountService._id,
        sequenceNumber: 5,
        ticketCode: 'A-005',
        publicToken: crypto.randomBytes(16).toString('hex'),
        status: 'waiting',
        counterId: counter2._id,
        estimatedWaitMinutes: 12,
      },
      {
        locationId: location._id,
        serviceDayId: serviceDay._id,
        serviceId: generalService._id,
        sequenceNumber: 6,
        ticketCode: 'G-006',
        publicToken: crypto.randomBytes(16).toString('hex'),
        status: 'cancelled',
        counterId: counter1._id,
        operatorId: operator._id,
        lastActionBy: operator._id,
        estimatedWaitMinutes: 23,
        cancelledAt: new Date(now - 4 * 60_000),
      },
    ];

    seededTickets = await Ticket.insertMany(demoTickets);
    serviceDay.lastSequence = demoTickets.length;
    await serviceDay.save();

    await Promise.all([
      Counter.updateOne(
        { _id: counter1._id },
        { $set: { lastAssignedAt: c1LastAssigned } }
      ),
      Counter.updateOne(
        { _id: counter2._id },
        { $set: { lastAssignedAt: c2LastAssigned } }
      ),
    ]);
  }

  console.log('[seed] Seed complete:', {
    mode: shouldReset ? 'reset' : 'idempotent',
    location: {
      id: location._id.toString(),
      code: location.code,
      name: location.name,
      timezone: location.timezone,
    },
    serviceDay: {
      localDate: serviceDay.localDate,
      status: serviceDay.status,
      lastSequence: serviceDay.lastSequence,
    },
    services: services.map((s) => ({
      prefix: s.prefix,
      name: s.name,
      averageDurationMinutes: s.averageDurationMinutes,
    })),
    counters: counters.map((c) => ({
      code: c.code,
      name: c.name,
      status: c.status,
    })),
    users: [superAdmin.toJSON(), admin.toJSON(), operator.toJSON()].map((u) => ({
      name: u.name,
      email: u.email,
      role: u.role,
    })),
    ticketsSeededNow: seededTickets.length,
    totalTicketsForToday: existingTicketCount || seededTickets.length,
  });
}

try {
  await seed();
} catch (error) {
  console.error('[seed] Failed:', error);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
