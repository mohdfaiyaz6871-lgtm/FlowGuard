import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAllowedOrigins } from '../src/config/env.js';
import { buildPublicBoardSnapshot } from '../src/services/publicBoard.js';
import {
  boardLocationRoom,
  isAuthorizedForLocationRoom,
  staffLocationRoom,
} from '../src/socket/index.js';

test('isAuthorizedForLocationRoom enforces user locationId when assigned and resolved location otherwise', () => {
  const assignedUser = { locationId: 'loc-1' };
  assert.equal(isAuthorizedForLocationRoom(assignedUser, 'loc-1', 'loc-1'), true);
  assert.equal(isAuthorizedForLocationRoom(assignedUser, 'loc-1', 'loc-2'), false);
  assert.equal(isAuthorizedForLocationRoom(assignedUser, 'loc-1', ''), false);

  const unassignedUser = { locationId: null };
  assert.equal(isAuthorizedForLocationRoom(unassignedUser, 'loc-1', 'loc-1'), true);
  assert.equal(isAuthorizedForLocationRoom(unassignedUser, 'loc-1', 'loc-2'), false);
});

test('room helpers format location rooms consistently', () => {
  assert.equal(staffLocationRoom('abc123'), 'location:abc123');
  assert.equal(boardLocationRoom('main'), 'board:MAIN');
});

test('buildPublicBoardSnapshot exposes only ticket numbers and counter names without IDs, tokens, JWTs, or visitor names', () => {
  const snapshot = buildPublicBoardSnapshot({
    location: {
      _id: '507f1f77bcf86cd799439011',
      name: 'FlowGuard Main Branch',
      code: 'MAIN',
    },
    localDate: '2026-12-06',
    isOpen: true,
    tickets: [
      {
        _id: '507f1f77bcf86cd799439022',
        ticketCode: 'G-001',
        status: 'serving',
        publicToken: 'secret-public-token-1',
        visitorName: 'Alice Example',
        counterId: { _id: '507f1f77bcf86cd799439033', name: 'Counter 1' },
      },
      {
        _id: '507f1f77bcf86cd799439023',
        ticketCode: 'A-002',
        status: 'called',
        publicToken: 'secret-public-token-2',
        counterId: { _id: '507f1f77bcf86cd799439034', name: 'Counter 2' },
      },
      {
        _id: '507f1f77bcf86cd799439024',
        ticketCode: 'G-003',
        status: 'waiting',
        publicToken: 'secret-public-token-3',
        counterId: { _id: '507f1f77bcf86cd799439033', name: 'Counter 1' },
      },
    ],
  });

  const serialized = JSON.stringify(snapshot);
  assert.equal(serialized.includes('507f1f77bcf86cd7994390'), false);
  assert.equal(serialized.includes('secret-public-token'), false);
  assert.equal(serialized.includes('Alice Example'), false);
  assert.equal(serialized.includes('publicToken'), false);
  assert.equal(serialized.includes('_id'), false);

  assert.deepEqual(snapshot.nowServing, [
    { ticketNumber: 'G-001', counterName: 'Counter 1', status: 'serving' },
  ]);
  assert.deepEqual(snapshot.called, [
    { ticketNumber: 'A-002', counterName: 'Counter 2', status: 'called' },
  ]);
  assert.deepEqual(snapshot.waiting, [
    { ticketNumber: 'G-003', counterName: 'Counter 1', status: 'waiting' },
  ]);
});

test('parseAllowedOrigins trims trailing slashes and supports comma-separated origins', () => {
  assert.equal(
    parseAllowedOrigins('https://flowguard.vercel.app/'),
    'https://flowguard.vercel.app'
  );
  assert.deepEqual(
    parseAllowedOrigins(
      'https://flowguard.vercel.app/, https://preview.flowguard.vercel.app'
    ),
    ['https://flowguard.vercel.app', 'https://preview.flowguard.vercel.app']
  );
});
