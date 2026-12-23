// The bank's tools as an MCP server, the same protocol Claude or ChatGPT connectors use. Reads answer at once. Writes
// that move money or lower protection go through `runProtected`, which needs the approval token in the call's `_meta`.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { APPROVAL_TOKEN_META } from '@tensorpass/aiconnect/approval-token';
import {
  COSIGN_ABOVE, CURRENCY, FREEZE_CARD, GET_ACCOUNTS, LIST_CARDS, LIST_PAYEES, LIST_TRANSACTIONS, SPENDING_BY_CATEGORY,
  TRANSFER_MONEY, UNFREEZE_CARD,
} from '../shared/bankTools.ts';
import { runProtected } from './approvals.ts';
import type { Session } from './sessions.ts';

const read = { readOnlyHint: true, openWorldHint: false };
const write = { readOnlyHint: false, openWorldHint: false };
const object = (properties: Record<string, object> = {}, required: string[] = []) => (
  { type: 'object' as const, properties, required, additionalProperties: false }
);
const days = (fallback: number) => (
  { type: 'integer', minimum: 1, maximum: 365, description: `How many days back, ${fallback} by default.` }
);
const cardId = { type: 'string', description: `The card's id from ${LIST_CARDS}.` };

export const TOOLS = [
  { name: GET_ACCOUNTS, title: 'Accounts', annotations: read, inputSchema: object(),
    description: `The visitor's accounts with their balances in ${CURRENCY}.` },
  { name: LIST_TRANSACTIONS, title: 'Transactions', annotations: read,
    description: `The visitor's transactions, newest first, in ${CURRENCY}. Money out is negative.`,
    inputSchema: object({
      category: { type: 'string',
        enum: ['groceries', 'dining', 'transport', 'bills', 'shopping', 'income', 'transfer'] },
      search: { type: 'string', description: 'Words of the description, in English or Arabic.' },
      days: days(90), limit: { type: 'integer', minimum: 1, maximum: 50 },
    }) },
  { name: SPENDING_BY_CATEGORY, title: 'Spending by category', annotations: read, inputSchema: object({ days: days(30) }),
    description: `What the visitor spent in each category, in ${CURRENCY}. Transfers are left out. The page draws it.` },
  { name: LIST_PAYEES, title: 'Saved payees', annotations: read, inputSchema: object(),
    description: 'The people and companies the visitor saved. Money can go to these alone.' },
  { name: LIST_CARDS, title: 'Cards', annotations: read, inputSchema: object(),
    description: 'The visitor\'s cards and whether each one is frozen.' },
  { name: FREEZE_CARD, title: 'Freeze a card', annotations: { ...write, destructiveHint: false, idempotentHint: true },
    description: 'Freeze a card at once, such as a lost one.', inputSchema: object({ card_id: cardId }, ['card_id']) },
  { name: UNFREEZE_CARD, title: 'Unfreeze a card', annotations: { ...write, destructiveHint: false, idempotentHint: true },
    description: 'Make a frozen card work again. The visitor confirms it with a passkey.',
    inputSchema: object({ card_id: cardId }, ['card_id']) },
  { name: TRANSFER_MONEY, title: 'Transfer money', annotations: { ...write, destructiveHint: true, idempotentHint: false },
    description: `Send ${CURRENCY} to a saved payee. The visitor confirms it with a passkey, and above ${COSIGN_ABOVE} `
      + `${CURRENCY} the joint account holder approves it too.`,
    inputSchema: object({
      payee_id: { type: 'string', description: `The payee's id from ${LIST_PAYEES}.` },
      amount: { type: 'number', exclusiveMinimum: 0, description: `The amount in ${CURRENCY}, two decimals at most.` },
      from: { type: 'string', enum: ['current', 'savings'], description: 'The account to pay from, current by default.' },
      note: { type: 'string', maxLength: 80 },
    }, ['payee_id', 'amount']) },
];

async function run(session: Session, name: string, args: Record<string, unknown>, token: unknown): Promise<unknown> {
  const { bank } = session;
  switch (name) {
    case GET_ACCOUNTS: return bank.accounts();
    case LIST_TRANSACTIONS: return bank.transactions(args);
    case SPENDING_BY_CATEGORY: return bank.spending(args.days);
    case LIST_PAYEES: return bank.payees;
    case LIST_CARDS: return bank.cards();
    case FREEZE_CARD: return bank.setFrozen(args.card_id, true);
    case UNFREEZE_CARD:
    case TRANSFER_MONEY: return runProtected(session, { name, arguments: args }, token);
    default: throw new Error(`The bank has no tool ${name}.`);
  }
}

export async function serveMcp(session: Session, request: IncomingMessage, response: ServerResponse, body: unknown) {
  const server = new Server({ name: 'safsaf-bank', version: '0.1.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const result = await run(session, params.name, params.arguments ?? {}, params._meta?.[APPROVAL_TOKEN_META]);
      return { content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result) }] };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { isError: true, content: [{ type: 'text', text: `The bank refused: ${reason}` }] };
    }
  });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  response.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(request, response, body);
}
