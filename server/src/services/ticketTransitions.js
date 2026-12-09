import mongoose from 'mongoose';
import { Counter, Ticket } from '../models/index.js';
import { emitQueueSyncEvents } from '../socket/index.js';
import { AppError } from '../utils/errors.js';
import { requireOpenServiceDay } from '../utils/serviceDay.js';

export const TICKET_TRANSITIONS = {
  call: {
    from: ['waiting'],
    to: 'called',
    timestampField: 'calledAt',
  },
  start_serving: {
    from: ['called'],
    to: 'serving',
    timestampField: 'servingStartedAt',
  },
  complete: {
    from: ['serving'],
    to: 'completed',
    timestampField: 'completedAt',
  },
  skip: {
    from: ['called'],
    to: 'waiting',
    timestampField: 'skippedAt',
  },
  cancel: {
    from: ['waiting', 'called', 'serving'],
    to: 'cancelled',
    timestampField: 'cancelledAt',
  },
};

export function populateTicketQuery(query) {
  return query
    .populate('serviceId', 'name prefix averageDurationMinutes')
    .populate('counterId', 'name code status')
    .populate('serviceDayId', 'localDate status')
    .populate('operatorId', 'name email role')
    .populate('lastActionBy', 'name email role');
}

function assertCounterPermission(counter, actor) {
  if (
    actor.role === 'operator' &&
    counter?.assignedOperatorId &&
    !counter.assignedOperatorId.equals(actor._id)
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You are not permitted to operate this counter'
    );
  }
}

export async function transitionTicket({ ticketId, action, actor }) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid ticket ID');
  }

  const spec = TICKET_TRANSITIONS[action];
  if (!spec) {
    throw new AppError(400, 'INVALID_ACTION', `Unsupported action: ${action}`);
  }

  const existing = await Ticket.findById(ticketId);
  if (!existing) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
  }

  const counter = existing.counterId
    ? await Counter.findById(existing.counterId)
    : null;
  if (counter) {
    assertCounterPermission(counter, actor);
  }

  if (!spec.from.includes(existing.status)) {
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `Cannot ${action.replace('_', ' ')} a ticket in "${existing.status}" status`
    );
  }

  if (action === 'call') {
    if (!counter) {
      throw new AppError(
        409,
        'COUNTER_NOT_ASSIGNED',
        'Ticket has no assigned counter'
      );
    }
    if (counter.status !== 'open') {
      throw new AppError(
        409,
        'COUNTER_CLOSED',
        'Counter must be open to call a ticket'
      );
    }
    const busyTicket = await Ticket.exists({
      serviceDayId: existing.serviceDayId,
      counterId: counter._id,
      status: { $in: ['called', 'serving'] },
      _id: { $ne: existing._id },
    });
    if (busyTicket) {
      throw new AppError(
        409,
        'COUNTER_BUSY',
        'Finish, skip, or cancel the current ticket before calling another'
      );
    }
  }

  const now = new Date();
  const updated = await Ticket.findOneAndUpdate(
    {
      _id: existing._id,
      status: { $in: spec.from },
    },
    {
      $set: {
        status: spec.to,
        operatorId: actor._id,
        lastActionBy: actor._id,
        [spec.timestampField]: now,
      },
    },
    { new: true }
  );

  if (!updated) {
    const latest = await Ticket.findById(existing._id).select('status');
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `Concurrent or invalid transition: ticket is currently "${latest?.status ?? 'unknown'}"`
    );
  }

  await emitQueueSyncEvents({
    locationId: updated.locationId,
    staffEvent: 'ticket:updated',
    staffPayload: {
      action,
      ticketCode: updated.ticketCode,
    },
    updateBoard: true,
  });

  return populateTicketQuery(Ticket.findById(updated._id));
}

export async function callNextTicketForCounter({ counterId, actor }) {
  if (!mongoose.isValidObjectId(counterId)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid counter ID');
  }

  const { location, serviceDay } = await requireOpenServiceDay(actor);

  const counter = await Counter.findOne({
    _id: counterId,
    locationId: location._id,
  });

  if (!counter) {
    throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found');
  }

  assertCounterPermission(counter, actor);

  if (counter.status !== 'open') {
    throw new AppError(
      409,
      'COUNTER_CLOSED',
      'Counter must be open to call the next ticket'
    );
  }

  const activeAtCounter = await Ticket.exists({
    serviceDayId: serviceDay._id,
    counterId: counter._id,
    status: { $in: ['called', 'serving'] },
  });

  if (activeAtCounter) {
    throw new AppError(
      409,
      'COUNTER_BUSY',
      'Finish, skip, or cancel the current ticket before calling the next ticket'
    );
  }

  const candidates = await Ticket.find({
    serviceDayId: serviceDay._id,
    counterId: counter._id,
    status: 'waiting',
  })
    .sort({ skippedAt: 1, sequenceNumber: 1 })
    .select('_id');

  if (candidates.length === 0) {
    throw new AppError(
      409,
      'NO_WAITING_TICKETS',
      `No waiting tickets in queue for ${counter.name}`
    );
  }

  for (const candidate of candidates) {
    const now = new Date();
    const claimed = await Ticket.findOneAndUpdate(
      {
        _id: candidate._id,
        counterId: counter._id,
        status: 'waiting',
      },
      {
        $set: {
          status: 'called',
          operatorId: actor._id,
          lastActionBy: actor._id,
          calledAt: now,
        },
      },
      { new: true }
    );

    if (claimed) {
      await emitQueueSyncEvents({
        locationId: location._id,
        locationCode: location.code,
        staffEvent: 'ticket:updated',
        staffPayload: {
          action: 'call_next',
          ticketCode: claimed.ticketCode,
        },
        updateBoard: true,
      });
      return populateTicketQuery(Ticket.findById(claimed._id));
    }

    // Another request raced us: if this counter now has an active ticket, reject immediately.
    const nowBusy = await Ticket.exists({
      serviceDayId: serviceDay._id,
      counterId: counter._id,
      status: { $in: ['called', 'serving'] },
    });
    if (nowBusy) {
      throw new AppError(
        409,
        'COUNTER_BUSY',
        'Another ticket was concurrently called for this counter'
      );
    }
  }

  throw new AppError(
    409,
    'NO_WAITING_TICKETS',
    'No waiting tickets remained available to call'
  );
}
