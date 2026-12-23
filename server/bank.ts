// The mock bank: one visitor's accounts, cards, payees and transactions, with the operations the assistant can ask
// for. Amounts are kept as whole fils, since decimal money drifts. Nothing here decides who may act: approvals.ts does
// that before it calls `transfer` or `unfreeze`.

import { randomUUID } from 'node:crypto';
import type {
  Account, Card, Category, CategoryTotal, Payee, Text, Transaction,
} from '../shared/bankTools.ts';

export class BankError extends Error {}

const DAY_MS = 86_400_000;
const text = (en: string, ar: string): Text => ({ en, ar });

type Seed = [daysAgo: number, description: Text, category: Category, fils: number];

const SALARY = text('Salary', 'الراتب');
const SEEDS: Seed[] = [
  [1, text('Green Basket Market', 'سوق السلة الخضراء'), 'groceries', -21_450],
  [2, text('Mint & Thyme Café', 'مقهى نعناع وزعتر'), 'dining', -6_800],
  [3, text('City Metro', 'مترو المدينة'), 'transport', -5_000],
  [5, text('Saffron Table', 'مائدة الزعفران'), 'dining', -24_300],
  [7, text('Electricity and water', 'الكهرباء والماء'), 'bills', -41_275],
  [9, text('Green Basket Market', 'سوق السلة الخضراء'), 'groceries', -33_900],
  [12, text('Papyrus Books', 'مكتبة البردي'), 'shopping', -14_500],
  [14, text('Mobile plan', 'باقة الهاتف'), 'bills', -19_900],
  [17, text('Airport taxi', 'تاكسي المطار'), 'transport', -8_650],
  [21, text('Saffron Table', 'مائدة الزعفران'), 'dining', -18_900],
  [25, SALARY, 'income', 1_850_000],
  [33, text('Green Basket Market', 'سوق السلة الخضراء'), 'groceries', -45_120],
  [38, text('Mint & Thyme Café', 'مقهى نعناع وزعتر'), 'dining', -9_250],
  [41, text('Electricity and water', 'الكهرباء والماء'), 'bills', -38_640],
  [47, text('Winter coat', 'معطف شتوي'), 'shopping', -52_000],
  [55, SALARY, 'income', 1_850_000],
];

const toAed = (fils: number) => fils / 100;

// The amount as whole fils. Only a real number with at most two decimals counts, so "5,000" or 0.001 is refused.
export function filsOf(amount: unknown): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw new BankError('The amount must be a number above 0.');
  }
  const fils = Math.round(amount * 100);
  if (!Number.isSafeInteger(fils) || Math.abs(fils / 100 - amount) > 1e-9) {
    throw new BankError('The amount can have two decimals at most.');
  }
  return fils;
}

export interface Transfer { from: Account['id']; payee: Payee; fils: number; note: string }

export interface TransactionFilter { category?: unknown; search?: unknown; days?: unknown; limit?: unknown }

function daysOf(value: unknown, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'number' || !(value >= 1 && value <= 365)) {
    throw new BankError('days must be a number from 1 to 365.');
  }
  return value;
}

export class Bank {
  private balances: Record<Account['id'], number> = { current: 1_284_055, savings: 4_600_000 };
  private cardList: Card[] = [
    { id: 'card-debit', name: text('Debit card', 'بطاقة الخصم'), last4: '4821', frozen: false },
    { id: 'card-online', name: text('Online card', 'بطاقة التسوق الإلكتروني'), last4: '7306', frozen: true },
  ];
  private history: (Omit<Transaction, 'amount' | 'date'> & { fils: number; at: number })[];
  readonly payees: Payee[] = [
    { id: 'payee-layla', name: text('Layla Haddad', 'ليلى حداد'), iban: 'AE•• •••• •••• 2214' },
    { id: 'payee-omar', name: text('Omar Nassar', 'عمر نصار'), iban: 'AE•• •••• •••• 9078' },
    { id: 'payee-landlord', name: text('Palm Court Rentals', 'إيجارات بالم كورت'), iban: 'AE•• •••• •••• 5540' },
  ];
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
    this.history = SEEDS.map(([daysAgo, description, category, fils], index) => ({
      id: `t${index + 1}`, at: now() - daysAgo * DAY_MS, description, category, fils, account: 'current',
    }));
  }

  accounts(): Account[] {
    return [
      { id: 'current', name: text('Current account', 'الحساب الجاري'), balance: toAed(this.balances.current) },
      { id: 'savings', name: text('Savings', 'حساب التوفير'), balance: toAed(this.balances.savings) },
    ];
  }

  cards(): Card[] {
    return this.cardList.map((card) => ({ ...card }));
  }

  transactions({ category, search, days, limit }: TransactionFilter = {}): Transaction[] {
    const since = this.now() - daysOf(days, 90) * DAY_MS;
    const wanted = typeof search === 'string' ? search.trim().toLowerCase() : '';
    const most = typeof limit === 'number' && limit >= 1 ? Math.min(Math.floor(limit), 50) : 20;
    return this.history
      .filter((entry) => entry.at >= since && (category === undefined || entry.category === category))
      .filter(({ description }) => `${description.en} ${description.ar}`.toLowerCase().includes(wanted))
      .sort((a, b) => b.at - a.at)
      .slice(0, most)
      .map(({ fils, at, ...entry }) => ({
        ...entry, amount: toAed(fils), date: new Date(at).toISOString().slice(0, 10),
      }));
  }

  spending(days: unknown): CategoryTotal[] {
    const since = this.now() - daysOf(days, 30) * DAY_MS;
    const totals = new Map<Category, number>();
    for (const { at, category, fils } of this.history) {
      if (at >= since && fils < 0 && category !== 'transfer') {
        totals.set(category, (totals.get(category) ?? 0) - fils);
      }
    }
    return [...totals].sort((a, b) => b[1] - a[1]).map(([category, fils]) => ({ category, total: toAed(fils) }));
  }

  card(id: unknown): Card {
    const card = this.cardList.find((each) => each.id === id);
    if (!card) {
      throw new BankError('There is no such card.');
    }
    return card;
  }

  setFrozen(id: unknown, frozen: boolean): Card {
    const card = this.card(id);
    card.frozen = frozen;
    return { ...card };
  }

  // Reads a transfer's arguments, and refuses one that could not run now.
  readTransfer(args: Record<string, unknown>): Transfer {
    const from = args.from ?? 'current';
    if (from !== 'current' && from !== 'savings') {
      throw new BankError('from must be "current" or "savings".');
    }
    const payee = this.payees.find(({ id }) => id === args.payee_id);
    if (!payee) {
      throw new BankError('That payee is not saved. New payees are added in the app, never by the assistant.');
    }
    if (args.note !== undefined && (typeof args.note !== 'string' || args.note.length > 80)) {
      throw new BankError('The note must be a text of 80 characters at most.');
    }
    const fils = filsOf(args.amount);
    if (fils > this.balances[from]) {
      throw new BankError('The balance does not cover this transfer.');
    }
    return { from, payee, fils, note: args.note ?? '' };
  }

  transfer(args: Record<string, unknown>): { payee: Payee; amount: number; from: Account['id']; balance: number } {
    const { from, payee, fils } = this.readTransfer(args);
    this.balances[from] -= fils;
    this.history.push({
      id: randomUUID(), at: this.now(), category: 'transfer', fils: -fils, account: from,
      description: text(`Transfer to ${payee.name.en}`, `تحويل إلى ${payee.name.ar}`),
    });
    return { payee, from, amount: toAed(fils), balance: toAed(this.balances[from]) };
  }
}
