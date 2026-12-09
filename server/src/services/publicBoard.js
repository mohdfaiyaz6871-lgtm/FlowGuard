import { Ticket } from '../models/index.js';
import { getCurrentServiceDayState } from '../utils/serviceDay.js';

export function buildPublicBoardSnapshot({
  location,
  localDate,
  isOpen,
  tickets,
}) {
  const toPublicItem = (ticket) => ({
    ticketNumber: String(ticket.ticketCode),
    counterName: ticket.counterId?.name
      ? String(ticket.counterId.name)
      : 'Unassigned',
    status: String(ticket.status),
  });

  const nowServing = tickets
    .filter((t) => t.status === 'serving')
    .map(toPublicItem);

  const called = tickets
    .filter((t) => t.status === 'called')
    .map(toPublicItem);

  const waiting = tickets
    .filter((t) => t.status === 'waiting')
    .map(toPublicItem);

  return {
    locationName: String(location.name),
    locationCode: String(location.code),
    localDate: String(localDate),
    isOpen: Boolean(isOpen),
    nowServing,
    called,
    waiting,
    updatedAt: new Date().toISOString(),
  };
}

export async function getPublicBoardSnapshot() {
  const { location, localDate, serviceDay, isOpen } =
    await getCurrentServiceDayState();

  let tickets = [];
  if (serviceDay) {
    tickets = await Ticket.find({
      serviceDayId: serviceDay._id,
      status: { $in: ['serving', 'called', 'waiting'] },
    })
      .select('ticketCode status sequenceNumber skippedAt counterId')
      .populate('counterId', 'name')
      .sort({ skippedAt: 1, sequenceNumber: 1 });
  }

  return buildPublicBoardSnapshot({
    location,
    localDate,
    isOpen,
    tickets,
  });
}
