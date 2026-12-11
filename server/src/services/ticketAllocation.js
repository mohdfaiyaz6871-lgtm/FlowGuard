import mongoose from 'mongoose';
import { Counter, Service, ServiceDay, Ticket } from '../models/index.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { requireOpenServiceDay } from '../utils/serviceDay.js';

export const ACTIVE_WORKLOAD_STATUSES = ['waiting', 'called', 'serving'];

function toIdString(value) {
  if (!value) return '';
  if (typeof value === 'object' && value._id) {
    return String(value._id);
  }
  return String(value);
}

export function parseCounterNumber(counter) {
  const candidates = [counter?.code, counter?.name];
  for (const text of candidates) {
    if (typeof text === 'string') {
      const match = text.match(/(\d+)/);
      if (match) {
        return Number(match[1]);
      }
    }
  }
  return Number.MAX_SAFE_INTEGER;
}

export function calculateCounterWorkload(tickets, servicesById) {
  let workloadMinutes = 0;
  let waitingCount = 0;

  for (const ticket of tickets) {
    if (!ACTIVE_WORKLOAD_STATUSES.includes(ticket.status)) {
      continue;
    }

    const service = servicesById.get(toIdString(ticket.serviceId));
    const duration = Number(service?.averageDurationMinutes) || 0;
    workloadMinutes += duration;

    if (ticket.status === 'waiting') {
      waitingCount += 1;
    }
  }

  return { workloadMinutes, waitingCount };
}

export function selectBestCounter(
  counters,
  activeTickets,
  servicesById,
  targetServiceId
) {
  const targetId = toIdString(targetServiceId);

  const eligibleCounters = counters.filter((counter) => {
    if (counter.status !== 'open') return false;
    const supported = counter.supportedServiceIds || [];
    return supported.some((id) => toIdString(id) === targetId);
  });

  if (eligibleCounters.length === 0) {
    return null;
  }

  const ticketsByCounter = new Map();
  for (const ticket of activeTickets) {
    if (!ACTIVE_WORKLOAD_STATUSES.includes(ticket.status)) {
      continue;
    }
    const counterKey = toIdString(ticket.counterId);
    if (!counterKey) continue;
    if (!ticketsByCounter.has(counterKey)) {
      ticketsByCounter.set(counterKey, []);
    }
    ticketsByCounter.get(counterKey).push(ticket);
  }

  const ranked = eligibleCounters.map((counter) => {
    const counterId = toIdString(counter._id ?? counter.id);
    const counterTickets = ticketsByCounter.get(counterId) || [];
    const { workloadMinutes, waitingCount } = calculateCounterWorkload(
      counterTickets,
      servicesById
    );
    const lastAssignedAtMs = counter.lastAssignedAt
      ? new Date(counter.lastAssignedAt).getTime()
      : 0;

    return {
      counter,
      workloadMinutes,
      waitingCount,
      lastAssignedAtMs,
      counterNumber: parseCounterNumber(counter),
      code: String(counter.code || counter.name || ''),
    };
  });

  ranked.sort((a, b) => {
    if (a.workloadMinutes !== b.workloadMinutes) {
      return a.workloadMinutes - b.workloadMinutes;
    }
    if (a.waitingCount !== b.waitingCount) {
      return a.waitingCount - b.waitingCount;
    }
    if (a.lastAssignedAtMs !== b.lastAssignedAtMs) {
      return a.lastAssignedAtMs - b.lastAssignedAtMs;
    }
    if (a.counterNumber !== b.counterNumber) {
      return a.counterNumber - b.counterNumber;
    }
    return a.code.localeCompare(b.code);
  });

  const best = ranked[0];
  return {
    counter: best.counter,
    workloadMinutes: best.workloadMinutes,
    waitingCount: best.waitingCount,
    estimatedWaitMinutes: Math.ceil(best.workloadMinutes),
  };
}

export function formatTicketCode(prefix, sequenceNumber) {
  const padded = String(sequenceNumber).padStart(3, '0');
  return `${String(prefix).trim().toUpperCase()}-${padded}`;
}

export async function createAllocatedTicket({ serviceId, user = null }) {
  if (!mongoose.isValidObjectId(serviceId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid serviceId is required');
  }

  const { location, serviceDay } = await requireOpenServiceDay(user);

  const service = await Service.findOne({
    _id: serviceId,
    locationId: location._id,
  });

  if (!service) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found');
  }

  if (!service.isActive) {
    throw new AppError(
      409,
      'SERVICE_INACTIVE',
      `Service "${service.name}" is currently disabled`
    );
  }

  const eligibleCounters = await Counter.find({
    locationId: location._id,
    status: 'open',
    supportedServiceIds: service._id,
  });

  if (eligibleCounters.length === 0) {
    throw new AppError(
      409,
      'NO_ELIGIBLE_COUNTER',
      `No open counter is currently available for ${service.name}`
    );
  }

  const eligibleCounterIds = eligibleCounters.map((c) => c._id);

  const [activeTickets, locationServices] = await Promise.all([
    Ticket.find({
      serviceDayId: serviceDay._id,
      counterId: { $in: eligibleCounterIds },
      status: { $in: ACTIVE_WORKLOAD_STATUSES },
    }).select('counterId serviceId status'),
    Service.find({ locationId: location._id }).select('averageDurationMinutes'),
  ]);

  const servicesById = new Map(
    locationServices.map((s) => [s._id.toString(), s])
  );

  const selection = selectBestCounter(
    eligibleCounters,
    activeTickets,
    servicesById,
    service._id
  );

  if (!selection) {
    throw new AppError(
      409,
      'NO_ELIGIBLE_COUNTER',
      `No open counter is currently available for ${service.name}`
    );
  }

  const updatedDay = await ServiceDay.findOneAndUpdate(
    { _id: serviceDay._id, status: 'open' },
    { $inc: { lastSequence: 1 } },
    { new: true }
  );

  if (!updatedDay) {
    throw new AppError(
      409,
      'SERVICE_DAY_CLOSED',
      'Service day is no longer open'
    );
  }

  const sequenceNumber = updatedDay.lastSequence;
  const ticketCode = formatTicketCode(service.prefix, sequenceNumber);

  const createdTicket = await Ticket.create({
    locationId: location._id,
    serviceDayId: serviceDay._id,
    serviceId: service._id,
    sequenceNumber,
    ticketCode,
    status: 'waiting',
    counterId: selection.counter._id,
    estimatedWaitMinutes: selection.estimatedWaitMinutes,
  });

  await Counter.updateOne(
    { _id: selection.counter._id },
    { $set: { lastAssignedAt: createdTicket.createdAt } }
  );

  await emitQueueSyncEvents({
    locationId: location._id,
    locationCode: location.code,
    staffEvent: 'ticket:updated',
    staffPayload: {
      action: 'created',
      ticketCode: createdTicket.ticketCode,
    },
    updateBoard: true,
  });

  const populatedTicket = await Ticket.findById(createdTicket._id)
    .populate('serviceId', 'name prefix averageDurationMinutes')
    .populate('counterId', 'name code status')
    .populate('serviceDayId', 'localDate status');

  const queueSnapshot = await getTicketQueueSnapshot(createdTicket);

  return {
    ticket: populatedTicket,
    queuePosition: queueSnapshot.queuePosition,
    ticketsAhead: queueSnapshot.ticketsAhead,
    allocation: {
      counterId: selection.counter._id,
      workloadMinutes: selection.workloadMinutes,
      waitingCount: selection.waitingCount,
      estimatedWaitMinutes: selection.estimatedWaitMinutes,
    },
  };
}

export function calculateTicketQueuePosition(
  ticket,
  counterTickets,
  servicesById
) {
  if (!ticket) {
    return { queuePosition: null, ticketsAhead: 0, estimatedWaitMinutes: 0 };
  }

  if (ticket.status === 'called' || ticket.status === 'serving') {
    return { queuePosition: 0, ticketsAhead: 0, estimatedWaitMinutes: 0 };
  }

  if (ticket.status !== 'waiting') {
    return { queuePosition: null, ticketsAhead: 0, estimatedWaitMinutes: 0 };
  }

  const selfId = toIdString(ticket._id);
  const selfSkipped = Boolean(ticket.skippedAt);

  const aheadTickets = counterTickets.filter((other) => {
    if (toIdString(other._id) === selfId) return false;
    if (other.status === 'serving' || other.status === 'called') return true;
    if (other.status !== 'waiting') return false;

    const otherSkipped = Boolean(other.skippedAt);
    if (!selfSkipped) {
      return !otherSkipped && other.sequenceNumber < ticket.sequenceNumber;
    }
    return !otherSkipped || other.sequenceNumber < ticket.sequenceNumber;
  });

  const workloadMinutes = aheadTickets.reduce((sum, item) => {
    const svc = servicesById.get(toIdString(item.serviceId));
    return sum + (Number(svc?.averageDurationMinutes) || 0);
  }, 0);

  return {
    queuePosition: aheadTickets.length + 1,
    ticketsAhead: aheadTickets.length,
    estimatedWaitMinutes: Math.ceil(workloadMinutes),
  };
}

export async function getTicketQueueSnapshot(ticket) {
  if (!ticket || !ticket.counterId) {
    return { queuePosition: null, ticketsAhead: 0, estimatedWaitMinutes: 0 };
  }

  if (ticket.status === 'called' || ticket.status === 'serving') {
    return { queuePosition: 0, ticketsAhead: 0, estimatedWaitMinutes: 0 };
  }

  if (ticket.status !== 'waiting') {
    return { queuePosition: null, ticketsAhead: 0, estimatedWaitMinutes: 0 };
  }

  const counterId = toIdString(ticket.counterId);
  const serviceDayId = toIdString(ticket.serviceDayId);
  const locationId = toIdString(ticket.locationId);

  const [counterTickets, locationServices] = await Promise.all([
    Ticket.find({
      serviceDayId,
      counterId,
      status: { $in: ACTIVE_WORKLOAD_STATUSES },
    }).select('_id serviceId status sequenceNumber skippedAt'),
    Service.find({ locationId }).select('averageDurationMinutes'),
  ]);

  const servicesById = new Map(
    locationServices.map((s) => [s._id.toString(), s])
  );

  return calculateTicketQueuePosition(ticket, counterTickets, servicesById);
}
