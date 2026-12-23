// The visitor's AI, played: TensorPass's gateway answers from a script, so the tests need no account. Everything else
// is real, from the SDK's approval gate to the bank's MCP server and the browser's passkey.

import type { Page } from '@playwright/test';

export interface PlayedCall { id: string; name: string; args: Record<string, unknown> }
export type Script = Record<string, string | PlayedCall>;

const event = (delta: unknown, reason: string | null) => (
  `data: ${JSON.stringify({ choices: [{ delta, finish_reason: reason }] })}\n\n`);

function streamed(answer: string | PlayedCall): string {
  const body = typeof answer === 'string' ? event({ content: answer }, 'stop') : event({ tool_calls: [{
    index: 0, id: answer.id, type: 'function',
    function: { name: answer.name, arguments: JSON.stringify(answer.args) },
  }] }, 'tool_calls');
  return `${body}data: [DONE]\n\n`;
}

interface Message { role: string; content: unknown; tool_call_id?: string }

// Answers each visitor question by its words, and each tool result by `tool:<call id>`. Returns the results the
// model read, by call id.
export async function playModel(page: Page, origin: string, script: Script): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  const headers = {
    'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'authorization, content-type, http-referer, x-title, x-tensorpass-dev-id',
  };
  await page.route('https://plan.tensorpass.app/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
    } else if (pathname === '/_plan/web/subscription') {
      await route.fulfill({ headers, json: { status: 'active', plans: [] } });
    } else if (pathname.endsWith('/chat/completions')) {
      const { messages } = request.postDataJSON() as { messages: Message[] };
      const last = messages.at(-1)!;
      if (last.role === 'tool') {
        results[last.tool_call_id!] = String(last.content);
      }
      const key = last.role === 'tool' ? `tool:${last.tool_call_id}` : String(last.content);
      await route.fulfill({ headers: { ...headers, 'content-type': 'text/event-stream' },
        body: streamed(script[key] ?? `Nothing played for ${key}`) });
    } else {
      await route.fulfill({ headers, json: {} });
    }
  });
  await page.addInitScript(() => localStorage.setItem('aiconnect:web-account', JSON.stringify({
    account: 'tensorpass', accessToken: 'played', refreshToken: 'played', expiresAt: Date.now() + 600_000,
  })));
  return results;
}
