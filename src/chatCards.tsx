// What the chat draws from the bank's own data: the summary on an approval card, and the spending chart. The payee and
// the card come from the bank's records by id, so the visitor approves what will happen, not what the model wrote.

import type { ToolCall } from '@tensorpass/aiconnect';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import {
  FREEZE_CARD, needsCosign, SPENDING_BY_CATEGORY, TRANSFER_MONEY, UNFREEZE_CARD,
} from '../shared/bankTools.ts';
import type { BankState, CategoryTotal } from '../shared/bankTools.ts';
import { COPY, money } from './copy.ts';
import type { Lang } from './copy.ts';

export function approvalDetails(state: BankState, lang: Lang) {
  const copy = COPY[lang];
  return ({ name, arguments: args }: ToolCall) => {
    if (name === FREEZE_CARD || name === UNFREEZE_CARD) {
      const card = state.cards.find(({ id }) => id === args.card_id);
      return card && <dl className="summary"><dt>{copy.card}</dt><dd>{card.name[lang]} <bdi>•• {card.last4}</bdi></dd></dl>;
    }
    const payee = state.payees.find(({ id }) => id === args.payee_id);
    const from = state.accounts.find(({ id }) => id === (args.from ?? 'current'));
    if (name !== TRANSFER_MONEY || !payee || !from || typeof args.amount !== 'number') {
      return undefined;
    }
    return (
      <>
        <dl className="summary">
          <dt>{copy.amount}</dt><dd className="summary-amount"><bdi>{money(args.amount, lang)}</bdi></dd>
          <dt>{copy.to}</dt><dd>{payee.name[lang]}<bdi className="iban" dir="ltr">{payee.iban}</bdi></dd>
          <dt>{copy.from}</dt><dd>{from.name[lang]}</dd>
          {args.note ? <><dt>{copy.note}</dt><dd><bdi>{String(args.note)}</bdi></dd></> : null}
        </dl>
        {needsCosign(args.amount) ? <p className="summary-both">{copy.needsBoth}</p> : null}
      </>
    );
  };
}

function totalsOf(turn: ChatTurn): CategoryTotal[] {
  const result = turn.tools.findLast(({ call }) => call.name === SPENDING_BY_CATEGORY)?.result;
  try {
    const totals: unknown = JSON.parse(result ?? '[]');
    return Array.isArray(totals) ? totals as CategoryTotal[] : [];
  } catch {
    return [];
  }
}

export function toolResults(lang: Lang) {
  const copy = COPY[lang];
  return (turn: ChatTurn) => {
    const totals = totalsOf(turn);
    if (totals.length === 0) {
      return null;
    }
    const most = Math.max(...totals.map(({ total }) => total));
    return (
      <section className="spending" aria-label={copy.spent}>
        <h3>{copy.spent}</h3>
        <ul>
          {totals.map(({ category, total }) => (
            <li key={category}>
              <span>{copy.categories[category]}</span><bdi>{money(total, lang)}</bdi>
              <i style={{ inlineSize: `${(total / most) * 100}%` }} />
            </li>
          ))}
        </ul>
      </section>
    );
  };
}
