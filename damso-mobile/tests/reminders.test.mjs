import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReminder } from '../src/data/reminders.ts';

function device(allowed = true) {
  const calls = [];
  return { calls, cancel: async () => { calls.push('cancel'); }, permitted: async ask => { calls.push(['permission', ask]); return allowed; }, schedule: async (hour, minute) => { calls.push(['schedule', hour, minute]); } };
}
test('logout and disabled settings cancel the device reminder without asking permission', async () => {
  const d = device(); await applyReminder(d, null); await applyReminder(d, { time: '19:00', enabled: false }); assert.deepEqual(d.calls, ['cancel', 'cancel']);
});
test('changing the daily time cancels the old reminder before scheduling a replacement', async () => {
  const d = device(); await applyReminder(d, { time: '19:05:00', enabled: true }, true); assert.deepEqual(d.calls, ['cancel', ['permission', true], ['schedule', 19, 5]]);
});
test('permission denial and invalid time cannot leave a new scheduled reminder', async () => {
  const d = device(false); await assert.rejects(applyReminder(d, { time: '19:00', enabled: true })); assert.equal(d.calls.some(c => Array.isArray(c) && c[0] === 'schedule'), false);
  const invalid = device(); await assert.rejects(applyReminder(invalid, { time: '25:00', enabled: true })); assert.deepEqual(invalid.calls, ['cancel']);
});
