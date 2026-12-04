import test from 'node:test';
import assert from 'node:assert/strict';
import { callbackTicket, validPending } from '../src/data/social.ts';

test('callback accepts one ticket only at the exact expected app callback', () => {
  const ticket = 'a'.repeat(43);
  assert.equal(callbackTicket('damso://auth/callback?ticket=' + ticket, 'damso://auth/callback'), ticket);
  for (const value of ['https://evil.example/auth/callback?ticket=' + ticket, 'damso://auth/callback/extra?ticket=' + ticket, 'damso://auth/callback?ticket=' + ticket + '&ticket=' + ticket, 'damso://auth/callback?ticket=short', 'damso://auth/callback?ticket=' + ticket + '#fragment']) assert.throws(() => callbackTicket(value, 'damso://auth/callback'));
  assert.throws(() => callbackTicket('damso://auth/callback?error=canceled', 'damso://auth/callback'), /취소/);
});

test('proof from an expired or malformed browser session is rejected', () => {
  const value = { verifier: 'a'.repeat(64), redirect: 'damso://auth/callback', link: false, created: 1000 };
  assert.equal(validPending(value, 1001), true);
  for (const invalid of [null, { ...value, verifier: 'weak' }, { ...value, link: 'true' }, { ...value, created: 2000 }]) assert.equal(validPending(invalid, 1001), false);
  assert.equal(validPending(value, 1000 + 15 * 60 * 1000), false);
});
