// The names and limits the page and the server both read. The page uses them to choose which card to show. The server
// never trusts that choice: it applies the same limits itself before money moves.

export const GET_ACCOUNTS = 'get_accounts';
export const LIST_TRANSACTIONS = 'list_transactions';
export const SPENDING_BY_CATEGORY = 'spending_by_category';
export const LIST_PAYEES = 'list_payees';
export const LIST_CARDS = 'list_cards';
export const FREEZE_CARD = 'freeze_card';
export const UNFREEZE_CARD = 'unfreeze_card';
export const TRANSFER_MONEY = 'transfer_money';

export const CURRENCY = 'AED';
// A transfer above this amount also needs the joint account holder.
export const COSIGN_ABOVE = 5_000;
export const COSIGNER = { en: 'Rana, joint account holder', ar: 'رنا، شريكة الحساب' };

export const needsCosign = (amount: unknown): boolean => Number(amount) > COSIGN_ABOVE;

export type Category = 'groceries' | 'dining' | 'transport' | 'bills' | 'shopping' | 'income' | 'transfer';
export interface Text { en: string; ar: string }
export interface Account { id: 'current' | 'savings'; name: Text; balance: number }
export interface Card { id: string; name: Text; last4: string; frozen: boolean }
export interface Payee { id: string; name: Text; iban: string }
export interface Transaction {
  id: string; date: string; description: Text; category: Category; amount: number; account: Account['id'];
}
export interface BankState {
  accounts: Account[]; cards: Card[]; payees: Payee[]; transactions: Transaction[]; hasPasskey: boolean;
  deskCode: string;
}
export interface CategoryTotal { category: Category; total: number }
export interface DeskRequest { id: string; from: Text; payee: Payee; amount: number; note: string; expiresAt: number }
