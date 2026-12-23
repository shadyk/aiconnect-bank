// What a page that skips the cards could try, played against the server's own checks.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decide, deskRequests, openRequest, outcomeOf, runProtected, tokenAfterPasskey, withdraw,
} from './approvals.ts';
import { createSession } from './sessions.ts';

const transfer = (amount: number, payee = 'payee-layla') => (
  { name: 'transfer_money', arguments: { payee_id: payee, amount } }
);
const balance = (session: ReturnType<typeof createSession>) => session.bank.accounts()[0].balance;
const later = () => Date.now() + 60_000;

test('no protected action runs without a token', async () => {
  const session = createSession();
  await assert.rejects(runProtected(session, transfer(50), undefined), /confirmation/);
  await assert.rejects(runProtected(session, transfer(50), 'made-up'));
  assert.equal(balance(session), 12_840.55);
});

test('a token pays once, for the exact transfer and the visitor it was signed for', async () => {
  const session = createSession();
  const token = tokenAfterPasskey(session, transfer(50));
  await assert.rejects(runProtected(session, transfer(5_000), token));
  await assert.rejects(runProtected(session, transfer(50, 'payee-omar'), token));
  await assert.rejects(runProtected(createSession(), transfer(50), token));
  assert.match(await runProtected(session, transfer(50), token), /Sent 50\.00 AED to Layla Haddad/);
  await assert.rejects(runProtected(session, transfer(50), token));
  assert.equal(balance(session), 12_790.55);
});

test('a passkey alone never moves an amount above the limit', async () => {
  const session = createSession();
  const token = tokenAfterPasskey(session, transfer(5_000.01));
  await assert.rejects(runProtected(session, transfer(5_000.01), token));
  assert.equal(balance(session), 12_840.55);
});

test('a small transfer\'s token opens no request', async () => {
  const session = createSession();
  await assert.rejects(openRequest(session, transfer(50), tokenAfterPasskey(session, transfer(50)), later()));
});

test('a large transfer runs once the second person approves, and only once', async () => {
  const [owner, rana] = [createSession(), createSession()];
  const { id } = await openRequest(owner, transfer(6_000), tokenAfterPasskey(owner, transfer(6_000)), later());
  assert.equal(outcomeOf(owner, id), null);
  assert.equal(deskRequests(owner)[0].payee.name.en, 'Layla Haddad');
  await assert.rejects(decide(owner, owner, id, 'approve'), /someone else/);
  const clicks = await Promise.allSettled([decide(owner, rana, id, 'approve'), decide(owner, rana, id, 'approve')]);
  assert.deepEqual(clicks.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  assert.equal(balance(owner), 6_840.55);
  assert.equal(outcomeOf(owner, id)?.status, 'approved');
});

test('a refused, withdrawn or late request moves nothing', async () => {
  const [owner, rana] = [createSession(), createSession()];
  const open = async (expiresAt: number) => (
    await openRequest(owner, transfer(6_000), tokenAfterPasskey(owner, transfer(6_000)), expiresAt)).id;
  const refused = await open(later());
  await decide(owner, rana, refused, 'refuse');
  assert.equal(outcomeOf(owner, refused)?.status, 'refused');
  const withdrawn = await open(later());
  withdraw(owner, withdrawn);
  await assert.rejects(decide(owner, rana, withdrawn, 'approve'), /no longer waits/);
  const late = await open(1);
  assert.equal(outcomeOf(owner, late)?.status, 'expired');
  await assert.rejects(decide(owner, rana, late, 'approve'), /no longer waits/);
  assert.equal(balance(owner), 12_840.55);
});

test('an approval the balance no longer covers leaves the request waiting', async () => {
  const [owner, rana] = [createSession(), createSession()];
  const ask = async () => (
    await openRequest(owner, transfer(8_000), tokenAfterPasskey(owner, transfer(8_000)), later())).id;
  const [first, second] = [await ask(), await ask()];
  await decide(owner, rana, first, 'approve');
  await assert.rejects(decide(owner, rana, second, 'approve'), /does not cover/);
  assert.equal(outcomeOf(owner, second), null);
  assert.equal(balance(owner), 4_840.55);
});

test('a passkey signs nothing for a tool outside its list', () => {
  assert.throws(() => tokenAfterPasskey(createSession(), { name: 'freeze_card', arguments: {} }), /does not confirm/);
});
