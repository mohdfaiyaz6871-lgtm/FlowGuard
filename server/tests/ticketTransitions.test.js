import assert from 'node:assert/strict';
import test from 'node:test';
import { TICKET_TRANSITIONS } from '../src/services/ticketTransitions.js';

test('defines exact allowed source and target states for all ticket actions', () => {
  assert.deepEqual(TICKET_TRANSITIONS.call, {
    from: ['waiting'],
    to: 'called',
    timestampField: 'calledAt',
  });
  assert.deepEqual(TICKET_TRANSITIONS.start_serving, {
    from: ['called'],
    to: 'serving',
    timestampField: 'servingStartedAt',
  });
  assert.deepEqual(TICKET_TRANSITIONS.complete, {
    from: ['serving'],
    to: 'completed',
    timestampField: 'completedAt',
  });
  assert.deepEqual(TICKET_TRANSITIONS.skip, {
    from: ['called'],
    to: 'waiting',
    timestampField: 'skippedAt',
  });
  assert.deepEqual(TICKET_TRANSITIONS.cancel, {
    from: ['waiting', 'called', 'serving'],
    to: 'cancelled',
    timestampField: 'cancelledAt',
  });
});

test('terminal states completed and cancelled have no allowed outgoing transitions', () => {
  for (const terminal of ['completed', 'cancelled']) {
    for (const spec of Object.values(TICKET_TRANSITIONS)) {
      assert.equal(spec.from.includes(terminal), false);
    }
  }
});
