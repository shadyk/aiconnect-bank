// One demo visitor per browser session: a random cookie that holds a bank of its own, so visitors never share money.
// Everything lives in memory and disappears when the server restarts.

import { randomBytes } from 'node:crypto';
import type { WebAuthnCredential } from '@simplewebauthn/server';
import type { Call, CosignEntry } from './approvals.ts';
import { Bank } from './bank.ts';

const MAX_SESSIONS = 2_000;

export interface Session {
  id: string;
  bank: Bank;
  // Opens the second person's desk for this visitor's requests.
  deskCode: string;
  passkey?: WebAuthnCredential;
  // One registration and one confirmation at a time. A confirmation's challenge belongs to one exact call.
  registration?: { challenge: string; expiresAt: number };
  confirmation?: { challenge: string; call: Call; expiresAt: number };
  requests: Map<string, CosignEntry>;
}

const sessions = new Map<string, Session>();

export const findSession = (id: string | undefined): Session | undefined => (id ? sessions.get(id) : undefined);

export function createSession(): Session {
  if (sessions.size >= MAX_SESSIONS) {
    sessions.delete(sessions.keys().next().value!);
  }
  const session: Session = {
    id: randomBytes(24).toString('base64url'), deskCode: randomBytes(9).toString('base64url'),
    bank: new Bank(), requests: new Map(),
  };
  sessions.set(session.id, session);
  return session;
}

export const sessionOfDesk = (code: unknown): Session | undefined => (
  [...sessions.values()].find(({ deskCode }) => deskCode === code)
);
