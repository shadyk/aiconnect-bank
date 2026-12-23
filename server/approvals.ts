// Who may act, decided on the server. The page shows the approval cards, but a script in the page could skip them, so
// every write that matters runs only with a one time token this file signs, bound to the tool, its exact arguments,
// the visitor and an expiry.
//
//   unfreeze a card, transfer up to the limit   the visitor's passkey signs a token the tool accepts
//   transfer above the limit                    the passkey signs a token that only opens a request; the tool itself
//                                               refuses it, and runs once the second person approves

import { randomBytes, randomUUID } from 'node:crypto';
import type { CosignOutcome } from '@tensorpass/aiconnect';
import {
  issueApprovalToken, MemoryApprovalTokenStore, verifyApprovalToken,
} from '@tensorpass/aiconnect/approval-token';
import { CURRENCY, needsCosign, TRANSFER_MONEY, UNFREEZE_CARD } from '../shared/bankTools.ts';
import type { DeskRequest } from '../shared/bankTools.ts';
import { BankError } from './bank.ts';
import type { Session } from './sessions.ts';

const TOKEN_LIFETIME_MS = 5 * 60_000;
const MAX_WAIT_MS = 24 * 60 * 60_000;
// The name a large transfer's token carries. No tool has it, so the token opens a request and moves nothing.
const REQUEST_ONLY = `${TRANSFER_MONEY}:request`;

const key = randomBytes(32);
const store = new MemoryApprovalTokenStore();

export interface Call { name: string; arguments: Record<string, unknown> }

export interface CosignEntry {
  id: string; call: Call; expiresAt: number; status: 'waiting' | 'approved' | 'refused' | 'withdrawn'; result?: string;
}

const claims = (session: Session, toolName: string, call: Call) => (
  { toolName, arguments: call.arguments, visitorId: session.id }
);

// Refuses a call no passkey should be asked for: another tool, or a transfer that could not run anyway.
export function checkConfirmable(session: Session, call: Call): void {
  if (call.name === UNFREEZE_CARD) {
    session.bank.card(call.arguments.card_id);
  } else if (call.name === TRANSFER_MONEY) {
    session.bank.readTransfer(call.arguments);
  } else {
    throw new BankError('A passkey does not confirm this action.');
  }
}

// The token for a call the visitor's passkey confirmed.
export function tokenAfterPasskey(session: Session, call: Call): string {
  checkConfirmable(session, call);
  const large = call.name === TRANSFER_MONEY && needsCosign(call.arguments.amount);
  return issueApprovalToken(
    { ...claims(session, large ? REQUEST_ONLY : call.name, call), expiresAt: Date.now() + TOKEN_LIFETIME_MS }, key,
  );
}

// Runs a protected write once its token holds, and spends the token.
export async function runProtected(session: Session, call: Call, token: unknown): Promise<string> {
  if (typeof token !== 'string') {
    throw new BankError('This action needs the visitor\'s confirmation.');
  }
  await verifyApprovalToken(token, claims(session, call.name, call), { key, store });
  if (call.name === UNFREEZE_CARD) {
    const card = session.bank.setFrozen(call.arguments.card_id, false);
    return `${card.name.en} ending ${card.last4} is active again.`;
  }
  const { payee, amount, balance } = session.bank.transfer(call.arguments);
  return `Sent ${amount.toFixed(2)} ${CURRENCY} to ${payee.name.en}. New balance: ${balance.toFixed(2)} ${CURRENCY}.`;
}

export async function openRequest(session: Session, call: Call, token: unknown, asked: unknown) {
  if (call.name !== TRANSFER_MONEY || typeof token !== 'string') {
    throw new BankError('This request needs the visitor\'s passkey first.');
  }
  await verifyApprovalToken(token, claims(session, REQUEST_ONLY, call), { key, store });
  session.bank.readTransfer(call.arguments);
  const latest = Date.now() + MAX_WAIT_MS;
  const expiresAt = typeof asked === 'number' && asked > 0 ? Math.min(asked, latest) : latest;
  const entry: CosignEntry = { id: randomUUID(), call, expiresAt, status: 'waiting' };
  session.requests.set(entry.id, entry);
  return { id: entry.id };
}

const isWaiting = (entry: CosignEntry) => entry.status === 'waiting' && entry.expiresAt > Date.now();

function requestOf(session: Session, id: unknown): CosignEntry {
  const entry = session.requests.get(String(id));
  if (!entry) {
    throw new BankError('There is no such request.');
  }
  return entry;
}

// What became of a request, or null while it waits.
export function outcomeOf(session: Session, id: unknown): CosignOutcome | null {
  const entry = requestOf(session, id);
  switch (entry.status) {
    case 'approved': return { status: 'approved', result: entry.result };
    case 'refused': return { status: 'refused' };
    default: return isWaiting(entry) ? null : { status: 'expired' };
  }
}

export function withdraw(session: Session, id: unknown): void {
  const entry = requestOf(session, id);
  if (isWaiting(entry)) {
    entry.status = 'withdrawn';
  }
}

export function deskRequests(owner: Session): DeskRequest[] {
  return [...owner.requests.values()].filter(isWaiting).map(({ id, call, expiresAt }) => {
    const { from, payee_id: payeeId, amount, note } = call.arguments;
    return {
      id, expiresAt, amount: Number(amount), note: typeof note === 'string' ? note : '',
      from: owner.bank.accounts().find((account) => account.id === (from ?? 'current'))!.name,
      payee: owner.bank.payees.find((payee) => payee.id === payeeId)!,
    };
  });
}

// The second person's decision. The status changes before the transfer runs, so two clicks move the money once.
export async function decide(owner: Session, decider: Session, id: unknown, decision: unknown): Promise<void> {
  if (owner.id === decider.id) {
    throw new BankError('You asked for this transfer, so someone else must decide it. Use a private window.');
  }
  const entry = requestOf(owner, id);
  if (!isWaiting(entry)) {
    throw new BankError('This request no longer waits.');
  }
  if (decision !== 'approve') {
    entry.status = 'refused';
    return;
  }
  // The balance may have changed since the visitor asked. A transfer that no longer fits stays waiting.
  owner.bank.readTransfer(entry.call.arguments);
  entry.status = 'approved';
  const token = issueApprovalToken(
    { ...claims(owner, TRANSFER_MONEY, entry.call), expiresAt: Date.now() + TOKEN_LIFETIME_MS }, key,
  );
  entry.result = await runProtected(owner, entry.call, token);
}
