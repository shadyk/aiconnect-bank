import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playModel } from './playedModel.ts';
import type { PlayedCall, Script } from './playedModel.ts';

const transfer = (id: string, amount: number): PlayedCall => (
  { id, name: 'transfer_money', args: { payee_id: 'payee-layla', amount, note: 'dinner' } });
const card = (page: Page, state: string) => page.locator(`.aic-approval[data-state="${state}"]`);
const answer = (page: Page) => page.locator('.aic-answer').last();

async function ask(page: Page, question: string) {
  const box = page.locator('.assistant').getByRole('textbox');
  await box.fill(question);
  await box.press('Enter');
}

async function openBank(page: Page, baseURL: string, script: Script, path = '/') {
  const results = await playModel(page, baseURL, script);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal',
    hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(path);
  return results;
}

async function setUpPasskey(page: Page) {
  await page.getByRole('button', { name: 'Set up passkey' }).click();
  await expect(page.getByText('Your passkey is set up.')).toBeVisible();
}

test('spending is read with no card and drawn as a chart', async ({ page, baseURL }) => {
  await openBank(page, baseURL!, {
    'Where did my money go?': { id: 's1', name: 'spending_by_category', args: {} },
    'tool:s1': 'Mostly on groceries and bills.',
  });
  await ask(page, 'Where did my money go?');
  await expect(answer(page)).toHaveText('Mostly on groceries and bills.');
  await expect(page.locator('.spending li')).toHaveCount(5);
  await expect(page.locator('.aic-approval')).toHaveCount(0);
});

test('a freeze waits for Approve, and Decline freezes nothing', async ({ page, baseURL }) => {
  const freeze = (id: string): PlayedCall => ({ id, name: 'freeze_card', args: { card_id: 'card-debit' } });
  await openBank(page, baseURL!, {
    'Freeze it': freeze('f1'), 'tool:f1': 'I left it active.', 'Yes, freeze it': freeze('f2'), 'tool:f2': 'Frozen.',
  });
  const debit = page.getByTestId('card-debit');
  await ask(page, 'Freeze it');
  await expect(card(page, 'pending')).toContainText('Debit card');
  await card(page, 'pending').getByRole('button', { name: 'Decline' }).click();
  await expect(answer(page)).toHaveText('I left it active.');
  await expect(debit).toHaveAttribute('data-frozen', 'false');
  await ask(page, 'Yes, freeze it');
  await card(page, 'pending').getByRole('button', { name: 'Approve' }).click();
  await expect(debit).toHaveAttribute('data-frozen', 'true');
});

test('a transfer needs a passkey, then moves the exact amount', async ({ page, baseURL }) => {
  const results = await openBank(page, baseURL!, {
    'Send 150 to Layla': transfer('t1', 150), 'tool:t1': 'Set up a passkey first.',
    'Now send it': transfer('t2', 150), 'tool:t2': 'Sent.',
  });
  const confirm = page.getByRole('button', { name: 'Confirm with a passkey' });
  await ask(page, 'Send 150 to Layla');
  await expect(card(page, 'pending')).toContainText('Layla Haddad');
  await confirm.click();
  await expect(answer(page)).toHaveText('Set up a passkey first.');
  await expect(page.getByTestId('current')).toContainText('12,840.55');

  await setUpPasskey(page);
  await ask(page, 'Now send it');
  await confirm.click();
  await expect(answer(page)).toHaveText('Sent.');
  expect(results.t2).toContain('Sent 150.00 AED to Layla Haddad');
  await expect(page.getByTestId('current')).toContainText('12,690.55');
});

test('a large transfer waits for Rana in another browser', async ({ page, baseURL, browser }) => {
  await openBank(page, baseURL!, { 'Send 6000 to Layla': transfer('b1', 6_000), 'tool:b1': 'Waiting for Rana.' });
  await setUpPasskey(page);
  await ask(page, 'Send 6000 to Layla');
  await page.getByRole('button', { name: 'Confirm with a passkey' }).click();
  await expect(card(page, 'cosigning')).toContainText('Rana');
  await expect(page.getByTestId('current')).toContainText('12,840.55');

  const link = await page.getByRole('textbox', { name: 'Transfers waiting for you' }).inputValue();
  const own = await page.context().newPage();
  await own.goto(link);
  await own.getByRole('button', { name: 'Approve' }).click();
  await expect(own.getByRole('status')).toContainText('someone else must decide');

  const rana = await (await browser.newContext()).newPage();
  await rana.goto(link);
  await expect(rana.getByRole('region', { name: 'Layla Haddad' })).toContainText('6,000.00');
  await rana.getByRole('button', { name: 'Approve' }).click();
  await expect(rana.getByRole('status')).toHaveText('Approved. The money was sent.');
  await expect(card(page, 'cosigned')).toContainText('Rana');
  await expect(page.getByTestId('current')).toContainText('6,840.55');
});

test('a script in the page that calls the bank directly moves nothing', async ({ page, baseURL }) => {
  await openBank(page, baseURL!, {});
  await expect(page.getByTestId('current')).toBeVisible();
  const text = await page.evaluate(async () => (await fetch('/api/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'transfer_money', arguments: { payee_id: 'payee-omar', amount: 10 } } }),
  })).text());
  expect(text).toContain('needs the visitor');
  await page.reload();
  await expect(page.getByTestId('current')).toContainText('12,840.55');
});

for (const [path, dir, heading] of [['/', 'ltr', 'Cards'], ['/?lang=ar', 'rtl', 'البطاقات']]) {
  test(`the ${dir} page fits a phone`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openBank(page, baseURL!, {}, path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', dir);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
}
