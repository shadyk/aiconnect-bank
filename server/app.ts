// The bank's HTTP server: the visitor's session, the JSON routes of the page and the second person's desk, the MCP
// server, and the built page.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { BankState } from '../shared/bankTools.ts';
import { decide, deskRequests, openRequest, outcomeOf, withdraw } from './approvals.ts';
import type { Call } from './approvals.ts';
import { BankError } from './bank.ts';
import { serveMcp } from './mcp.ts';
import { confirm, confirmationOptions, register, registrationOptions } from './passkeys.ts';
import { createSession, findSession, sessionOfDesk } from './sessions.ts';
import type { Session } from './sessions.ts';

const COOKIE = 'safsaf-session';
const MAX_BODY = 100_000;
const DIST = join(import.meta.dirname, '..', 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mjs': 'text/javascript',
};

type Body = Record<string, unknown>;

function originOf(request: IncomingMessage): string {
  return process.env.PUBLIC_ORIGIN || `http://${request.headers.host}`;
}

function sessionOf(request: IncomingMessage, response: ServerResponse): Session {
  const cookies = request.headers.cookie?.split(/;\s*/) ?? [];
  const id = cookies.find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const known = findSession(id);
  if (known) {
    return known;
  }
  const session = createSession();
  const secure = originOf(request).startsWith('https:') ? '; Secure' : '';
  response.setHeader('set-cookie', `${COOKIE}=${session.id}; Path=/; HttpOnly; SameSite=Strict${secure}`);
  return session;
}

async function bodyOf(request: IncomingMessage): Promise<Body> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) {
      throw new BankError('The request is too large.');
    }
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Body;
  } catch {
    throw new BankError('The request is not JSON.');
  }
}

function callOf({ call }: Body): Call {
  const { name, arguments: args } = (call ?? {}) as Partial<Call>;
  if (typeof name !== 'string' || typeof args !== 'object' || args === null || Array.isArray(args)) {
    throw new BankError('The request names no action.');
  }
  return { name, arguments: args };
}

function deskOwner(code: unknown): Session {
  const owner = sessionOfDesk(code);
  if (!owner) {
    throw new BankError('This link is not valid any more.');
  }
  return owner;
}

const stateOf = ({ bank, passkey, deskCode }: Session): BankState => ({
  accounts: bank.accounts(), cards: bank.cards(), payees: bank.payees, transactions: bank.transactions({ limit: 8 }),
  hasPasskey: Boolean(passkey), deskCode,
});

type Route = (session: Session, body: Body, origin: string) => unknown;

const ROUTES: Record<string, Route> = {
  '/api/state': (session) => stateOf(session),
  '/api/passkey/register-options': (session, _body, origin) => registrationOptions(session, origin),
  '/api/passkey/register': (session, { response }, origin) => (
    register(session, response as RegistrationResponseJSON, origin)),
  '/api/passkey/confirm-options': (session, body, origin) => confirmationOptions(session, callOf(body), origin),
  '/api/passkey/confirm': async (session, { response }, origin) => (
    { token: await confirm(session, response as AuthenticationResponseJSON, origin) }),
  '/api/cosign': (session, body) => openRequest(session, callOf(body), body.approvalToken, body.expiresAt),
  '/api/cosign/outcome': (session, { id }) => ({ outcome: outcomeOf(session, id) }),
  '/api/cosign/withdraw': (session, { id }) => withdraw(session, id),
  '/api/desk': (_session, { code }) => ({ requests: deskRequests(deskOwner(code)) }),
  '/api/desk/decide': (session, { code, id, decision }) => decide(deskOwner(code), session, id, decision),
};

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    .end(JSON.stringify(value ?? {}));
}

async function serveApi(request: IncomingMessage, response: ServerResponse, path: string): Promise<void> {
  if (request.method !== 'POST') {
    json(response, 405, { error: 'Use POST.' });
    return;
  }
  // A browser names the page a POST comes from. Another site's page is refused, besides the cookie's SameSite.
  const { origin } = request.headers;
  if (origin && origin !== originOf(request)) {
    json(response, 403, { error: 'This request comes from another site.' });
    return;
  }
  const route = ROUTES[path];
  if (!route && path !== '/api/mcp') {
    json(response, 404, { error: 'There is no such route.' });
    return;
  }
  const session = sessionOf(request, response);
  const body = await bodyOf(request);
  if (!route) {
    await serveMcp(session, request, response, body);
    return;
  }
  json(response, 200, await route(session, body, originOf(request)));
}

async function servePage(response: ServerResponse, path: string): Promise<void> {
  // The page's files have plain names, so an escaped path names none of them.
  const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
  if (!file.startsWith(DIST + sep)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(file);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff' }).end(content);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found. Run `npm run build` first.');
  }
}

export const app = createServer((request, response) => {
  const path = new URL(request.url ?? '/', 'http://bank').pathname;
  const served = path.startsWith('/api/') ? serveApi(request, response, path) : servePage(response, path);
  served.catch((error: unknown) => {
    // A bad request must not take the server down. Only the bank's own refusals are spelled out to the page.
    const known = error instanceof BankError;
    if (!known) {
      console.error(error);
    }
    if (!response.headersSent) {
      json(response, known ? 400 : 500, { error: known ? error.message : 'That could not be completed.' });
    }
  });
});
