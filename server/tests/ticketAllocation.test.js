import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCounterWorkload,
  calculateTicketQueuePosition,
  formatTicketCode,
  parseCounterNumber,
  selectBestCounter,
} from '../src/services/ticketAllocation.js';

function makeServicesMap(entries) {
  return new Map(entries.map((s) => [s._id, s]));
}

test('selects open supporting counter with lowest estimated workload across waiting, called, and serving', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-g', averageDurationMinutes: 8 },
    { _id: 'svc-a', averageDurationMinutes: 15 },
  ]);

  const counters = [
    {
      _id: 'c1',
      code: 'C1',
      status: 'open',
      supportedServiceIds: ['svc-g', 'svc-a'],
      lastAssignedAt: null,
    },
    {
      _id: 'c2',
      code: 'C2',
      status: 'open',
      supportedServiceIds: ['svc-g', 'svc-a'],
      lastAssignedAt: null,
    },
  ];

  // C1 has 1 serving (15m) + 1 called (8m) = 23m
  // C2 has 1 waiting (8m) + 1 completed (15m, ignored) + 1 cancelled (15m, ignored) = 8m
  const activeTickets = [
    { counterId: 'c1', serviceId: 'svc-a', status: 'serving' },
    { counterId: 'c1', serviceId: 'svc-g', status: 'called' },
    { counterId: 'c2', serviceId: 'svc-g', status: 'waiting' },
    { counterId: 'c2', serviceId: 'svc-a', status: 'completed' },
    { counterId: 'c2', serviceId: 'svc-a', status: 'cancelled' },
    { counterId: 'c2', serviceId: 'svc-a', status: 'no_show' },
  ];

  const result = selectBestCounter(counters, activeTickets, servicesById, 'svc-g');
  assert.equal(result.counter._id, 'c2');
  assert.equal(result.workloadMinutes, 8);
  assert.equal(result.waitingCount, 1);
  assert.equal(result.estimatedWaitMinutes, 8);
});

test('ignores closed counters and counters not supporting the requested service', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-g', averageDurationMinutes: 10 },
    { _id: 'svc-d', averageDurationMinutes: 12 },
  ]);

  const counters = [
    {
      _id: 'c1',
      code: 'C1',
      status: 'closed',
      supportedServiceIds: ['svc-d'],
      lastAssignedAt: null,
    },
    {
      _id: 'c2',
      code: 'C2',
      status: 'open',
      supportedServiceIds: ['svc-g'],
      lastAssignedAt: null,
    },
  ];

  const result = selectBestCounter(counters, [], servicesById, 'svc-d');
  assert.equal(result, null);
});

test('tie-breaker 1: prefers fewer waiting tickets when workload minutes are equal', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-5', averageDurationMinutes: 5 },
    { _id: 'svc-10', averageDurationMinutes: 10 },
  ]);

  const counters = [
    {
      _id: 'c1',
      code: 'C1',
      status: 'open',
      supportedServiceIds: ['svc-5', 'svc-10'],
      lastAssignedAt: null,
    },
    {
      _id: 'c2',
      code: 'C2',
      status: 'open',
      supportedServiceIds: ['svc-5', 'svc-10'],
      lastAssignedAt: null,
    },
  ];

  // Both have 10m workload: C1 has 2 waiting tickets (5m + 5m), C2 has 1 serving ticket (10m, 0 waiting)
  const activeTickets = [
    { counterId: 'c1', serviceId: 'svc-5', status: 'waiting' },
    { counterId: 'c1', serviceId: 'svc-5', status: 'waiting' },
    { counterId: 'c2', serviceId: 'svc-10', status: 'serving' },
  ];

  const result = selectBestCounter(counters, activeTickets, servicesById, 'svc-5');
  assert.equal(result.counter._id, 'c2');
  assert.equal(result.workloadMinutes, 10);
  assert.equal(result.waitingCount, 0);
});

test('tie-breaker 2: prefers oldest lastAssignedAt (null before dated, older before newer)', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-g', averageDurationMinutes: 10 },
  ]);

  const counters = [
    {
      _id: 'c1',
      code: 'C1',
      status: 'open',
      supportedServiceIds: ['svc-g'],
      lastAssignedAt: '2026-12-06T10:05:00.000Z',
    },
    {
      _id: 'c2',
      code: 'C2',
      status: 'open',
      supportedServiceIds: ['svc-g'],
      lastAssignedAt: '2026-12-06T10:01:00.000Z',
    },
  ];

  const olderWinner = selectBestCounter(counters, [], servicesById, 'svc-g');
  assert.equal(olderWinner.counter._id, 'c2');

  const withNeverAssigned = [
    ...counters,
    {
      _id: 'c3',
      code: 'C3',
      status: 'open',
      supportedServiceIds: ['svc-g'],
      lastAssignedAt: null,
    },
  ];

  const neverAssignedWinner = selectBestCounter(
    withNeverAssigned,
    [],
    servicesById,
    'svc-g'
  );
  assert.equal(neverAssignedWinner.counter._id, 'c3');
});

test('tie-breaker 3: prefers lowest counter number numerically (C2 before C10)', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-g', averageDurationMinutes: 8 },
  ]);

  const sharedTime = '2026-12-06T10:00:00.000Z';
  const counters = [
    {
      _id: 'c10',
      code: 'C10',
      name: 'Counter 10',
      status: 'open',
      supportedServiceIds: ['svc-g'],
      lastAssignedAt: sharedTime,
    },
    {
      _id: 'c2',
      code: 'C2',
      name: 'Counter 2',
      status: 'open',
      supportedServiceIds: ['svc-g'],
      lastAssignedAt: sharedTime,
    },
  ];

  const result = selectBestCounter(counters, [], servicesById, 'svc-g');
  assert.equal(result.counter._id, 'c2');
  assert.equal(parseCounterNumber(result.counter), 2);
});

test('estimates wait as Math.ceil(current workload minutes)', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-frac', averageDurationMinutes: 7.2 },
  ]);

  const counters = [
    {
      _id: 'c1',
      code: 'C1',
      status: 'open',
      supportedServiceIds: ['svc-frac'],
      lastAssignedAt: null,
    },
  ];

  const emptyResult = selectBestCounter(counters, [], servicesById, 'svc-frac');
  assert.equal(emptyResult.estimatedWaitMinutes, 0);

  const activeTickets = [
    { counterId: 'c1', serviceId: 'svc-frac', status: 'serving' },
  ];
  const busyResult = selectBestCounter(
    counters,
    activeTickets,
    servicesById,
    'svc-frac'
  );
  assert.equal(busyResult.workloadMinutes, 7.2);
  assert.equal(busyResult.estimatedWaitMinutes, 8);
});

test('calculateCounterWorkload and formatTicketCode work as expected', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-1', averageDurationMinutes: 6 },
  ]);
  const summary = calculateCounterWorkload(
    [
      { serviceId: 'svc-1', status: 'waiting' },
      { serviceId: 'svc-1', status: 'called' },
      { serviceId: 'svc-1', status: 'completed' },
    ],
    servicesById
  );
  assert.deepEqual(summary, { workloadMinutes: 12, waitingCount: 1 });
  assert.equal(formatTicketCode('g', 1), 'G-001');
  assert.equal(formatTicketCode('A', 42), 'A-042');
  assert.equal(formatTicketCode('D', 1005), 'D-1005');
});

test('calculateTicketQueuePosition accounts for serving, called, waiting, and skipped tickets ahead', () => {
  const servicesById = makeServicesMap([
    { _id: 'svc-g', averageDurationMinutes: 8 },
    { _id: 'svc-a', averageDurationMinutes: 15 },
  ]);

  const tServing = {
    _id: 't1',
    serviceId: 'svc-a',
    status: 'serving',
    sequenceNumber: 1,
    skippedAt: null,
  };
  const tWaitingNext = {
    _id: 't2',
    serviceId: 'svc-g',
    status: 'waiting',
    sequenceNumber: 2,
    skippedAt: null,
  };
  const tSkippedEarlier = {
    _id: 't0',
    serviceId: 'svc-g',
    status: 'waiting',
    sequenceNumber: 0,
    skippedAt: '2026-12-11T10:00:00.000Z',
  };
  const counterTickets = [tServing, tWaitingNext, tSkippedEarlier];

  assert.deepEqual(
    calculateTicketQueuePosition(tServing, counterTickets, servicesById),
    { queuePosition: 0, ticketsAhead: 0, estimatedWaitMinutes: 0 }
  );

  // tWaitingNext (unskipped) is behind tServing only (ahead of tSkippedEarlier)
  assert.deepEqual(
    calculateTicketQueuePosition(tWaitingNext, counterTickets, servicesById),
    { queuePosition: 2, ticketsAhead: 1, estimatedWaitMinutes: 15 }
  );

  // tSkippedEarlier is behind both tServing (15m) and tWaitingNext (8m)
  assert.deepEqual(
    calculateTicketQueuePosition(tSkippedEarlier, counterTickets, servicesById),
    { queuePosition: 3, ticketsAhead: 2, estimatedWaitMinutes: 23 }
  );
});
