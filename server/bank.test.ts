import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bank, BankError, filsOf } from './bank.ts';

test('an amount is a number above 0 with two decimals at most', () => {
  assert.equal(filsOf(19.99), 1999);
  assert.equal(filsOf(1.1), 110);
  for (const wrong of [0, -5, 0.001, NaN, Infinity, '50', '5,000', null, undefined]) {
    assert.throws(() => filsOf(wrong), BankError, String(wrong));
  }
});

test('a transfer takes the exact amount from the account and appears first in the history', () => {
  const bank = new Bank();
  const { balance } = bank.transfer({ payee_id: 'payee-layla', amount: 0.1 });
  assert.equal(balance, 12_840.45);
  assert.equal(bank.accounts()[0].balance, 12_840.45);
  assert.deepEqual([bank.transactions()[0].amount, bank.transactions()[0].category], [-0.1, 'transfer']);
});

test('a transfer above the balance, to an unknown payee or from an unknown account changes nothing', () => {
  const bank = new Bank();
  const before = bank.accounts();
  assert.throws(() => bank.transfer({ payee_id: 'payee-layla', amount: 12_840.56 }), /does not cover/);
  assert.throws(() => bank.transfer({ payee_id: 'payee-stranger', amount: 1 }), /not saved/);
  assert.throws(() => bank.transfer({ payee_id: 'payee-layla', amount: 1, from: 'toString' }), /from must be/);
  assert.deepEqual(bank.accounts(), before);
});

test('spending adds up by category for the days asked, with income and transfers left out', () => {
  const bank = new Bank();
  bank.transfer({ payee_id: 'payee-omar', amount: 100 });
  const spending = bank.spending(undefined);
  assert.deepEqual(spending.map(({ category }) => category), ['bills', 'groceries', 'dining', 'shopping', 'transport']);
  assert.equal(spending.find(({ category }) => category === 'dining')!.total, 500);
  assert.ok(bank.spending(60)[0].total > spending[0].total);
});

test('transactions are found by their Arabic or English words', () => {
  const bank = new Bank();
  assert.equal(bank.transactions({ search: 'saffron' }).length, 2);
  assert.equal(bank.transactions({ search: 'الزعفران' }).length, 2);
});
