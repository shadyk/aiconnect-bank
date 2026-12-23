# Safsaf: a bank assistant on the visitor's own AI

A mock mobile bank built on [TensorPass AI Connect](https://github.com/tensorpass/aiconnect). The assistant runs on the AI account each visitor already has, so the bank holds no provider key. It answers in English and Arabic, and it can act: freeze a card, or send money.

The question it explores: **how do you let an AI near a payment without trusting the AI, or the page it runs in?**

![A 6,000 AED transfer waiting for a passkey](docs/transfer.png)

*Safsaf is fictional. All accounts, people and payments are fake. The screenshots use the scripted model from the browser tests.*

## Who approves what

| Action | What it takes |
| --- | --- |
| Read balances, transactions, spending, cards, payees | Nothing |
| Freeze a card | The visitor's click |
| Unfreeze a card | The visitor's passkey |
| Transfer up to 5,000 AED | The visitor's passkey |
| Transfer above 5,000 AED | The visitor's passkey, then the joint account holder |
| Add a payee | The assistant has no tool for it |

## What the server enforces

The approval cards live in the page, and a script in the page could skip them. So the server decides again:

1. **The passkey confirms one exact call.** Its challenge is stored with the tool, payee and amount, and the approval token is signed for that stored call.
2. **A token works once**, for that call, that visitor and five minutes.
3. **A passkey alone cannot send a large amount.** Its token can only open a request. The transfer tool refuses it.
4. **Nobody approves their own request**, and a double click moves the money once.
5. **The card shows the bank's data.** The payee's name and masked IBAN come from the bank's records, not from the model's words.

`server/approvals.test.ts` tries to break each of the token and approval rules.

Freezing a card is protected only by the click. It is the safe direction, and undoing it needs the passkey.

## Run it

You need Node.js 22.18 or later.

```bash
npm install
npx @tensorpass/aiconnect site-key your-domain.example   # creates your public site key
cp .env.example .env                                     # paste the key here
npm run dev                                              # http://localhost:5173
```

To play the joint account holder, copy the link in the Security section into a private window. Add `?lang=ar` for Arabic.

```bash
npm test                    # the bank and its approval rules
npx playwright install chromium
npm run e2e                 # the whole flow in Chrome, with a virtual passkey and a scripted model
npm run build && npm start  # production, on http://localhost:8787
```

Behind a proxy, set `PUBLIC_ORIGIN` to the site's `https://` address. Passkeys are checked against it.

## How it fits together

```
visitor's AI  <->  AI Connect in the page  <->  /api/mcp   server/mcp.ts        the tools
                   approval cards          <->  /api/...   server/passkeys.ts   one passkey, one call
                                                           server/approvals.ts  tokens, second person
                                                           server/bank.ts       balances in whole fils
```

## What a real bank would add

- Sign-in. Here a visitor is a random cookie, and the joint holder is whoever opens the link in another browser.
- A database. State lives in memory and resets when the server restarts, so it runs as a single process.
- Rate limits, daily limits, fraud checks and an audit log.

## AI assistance

Claude wrote the code, tests and this README, directed by the repository's owner.

## Licence

MIT
