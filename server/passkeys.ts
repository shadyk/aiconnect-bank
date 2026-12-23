// The visitor's passkey, through WebAuthn. The challenge of a confirmation is stored with the exact call it confirms,
// and the token is signed for that stored call. A passkey prompt for 50 AED to Layla cannot approve anything else,
// which is the "dynamic linking" idea of strong customer authentication.

import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { checkConfirmable, tokenAfterPasskey } from './approvals.ts';
import type { Call } from './approvals.ts';
import { BankError } from './bank.ts';
import type { Session } from './sessions.ts';

const CHALLENGE_LIFETIME_MS = 5 * 60_000;
const rpIdOf = (origin: string) => new URL(origin).hostname;

export async function registrationOptions(session: Session, origin: string) {
  if (session.passkey) {
    throw new BankError('This visitor already has a passkey.');
  }
  const options = await generateRegistrationOptions({
    rpName: 'Safsaf demo bank', rpID: rpIdOf(origin), userName: 'demo-visitor', userDisplayName: 'Demo visitor',
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  });
  session.registration = { challenge: options.challenge, expiresAt: Date.now() + CHALLENGE_LIFETIME_MS };
  return options;
}

export async function register(session: Session, response: RegistrationResponseJSON, origin: string): Promise<void> {
  const pending = session.registration;
  session.registration = undefined;
  if (session.passkey || !pending || pending.expiresAt < Date.now()) {
    throw new BankError('Start the passkey setup again.');
  }
  const { verified, registrationInfo } = await verifyRegistrationResponse({
    response, expectedChallenge: pending.challenge, expectedOrigin: origin, expectedRPID: rpIdOf(origin),
  });
  if (!verified || !registrationInfo) {
    throw new BankError('The passkey could not be verified.');
  }
  session.passkey = registrationInfo.credential;
}

export async function confirmationOptions(session: Session, call: Call, origin: string) {
  if (!session.passkey) {
    throw new BankError('Set up a passkey in the Security section first.');
  }
  checkConfirmable(session, call);
  const { id, transports } = session.passkey;
  const options = await generateAuthenticationOptions({
    rpID: rpIdOf(origin), allowCredentials: [{ id, transports }], userVerification: 'required',
  });
  session.confirmation = { challenge: options.challenge, call, expiresAt: Date.now() + CHALLENGE_LIFETIME_MS };
  return options;
}

// Checks the passkey's signature and returns the token of the call its challenge was made for.
export async function confirm(session: Session, response: AuthenticationResponseJSON, origin: string): Promise<string> {
  const pending = session.confirmation;
  session.confirmation = undefined;
  if (!session.passkey || !pending || pending.expiresAt < Date.now()) {
    throw new BankError('This confirmation expired. Ask again.');
  }
  const { verified, authenticationInfo } = await verifyAuthenticationResponse({
    response, expectedChallenge: pending.challenge, expectedOrigin: origin, expectedRPID: rpIdOf(origin),
    credential: session.passkey,
  });
  if (!verified) {
    throw new BankError('The passkey did not confirm this action.');
  }
  session.passkey.counter = authenticationInfo.newCounter;
  return tokenAfterPasskey(session, pending.call);
}
