// The page's words in English and Arabic, and how it writes money and dates.

import type { Category } from '../shared/bankTools.ts';
import {
  CURRENCY, FREEZE_CARD, GET_ACCOUNTS, LIST_CARDS, LIST_PAYEES, LIST_TRANSACTIONS, SPENDING_BY_CATEGORY,
  TRANSFER_MONEY, UNFREEZE_CARD,
} from '../shared/bankTools.ts';

export type Lang = 'en' | 'ar';

export const langOf = (search: string): Lang => (new URLSearchParams(search).get('lang') === 'ar' ? 'ar' : 'en');

export function setPageLanguage(lang: Lang): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

const TAG = { en: 'en-AE', ar: 'ar-AE-u-nu-latn' };

export const money = (amount: number, lang: Lang): string => new Intl.NumberFormat(TAG[lang], {
  style: 'currency', currency: CURRENCY, currencyDisplay: lang === 'ar' ? 'symbol' : 'code',
}).format(amount);

export const shortDate = (date: string, lang: Lang): string => (
  new Intl.DateTimeFormat(TAG[lang], { day: 'numeric', month: 'short' }).format(new Date(date)));

export const COPY = {
  en: {
    bank: 'Safsaf', demo: 'Demo bank. No real money or customers.', switchLang: 'العربية', total: 'Total balance',
    cards: 'Cards', frozen: 'Frozen', active: 'Active', activity: 'Recent activity', security: 'Security',
    passkeyReady: 'Your passkey is set up. It confirms transfers and unfreezing a card.',
    passkeyMissing: 'Set up a passkey to confirm transfers and unfreeze a card.',
    passkeySetUp: 'Set up passkey', passkeyFailed: 'The passkey was not set up. Try again.',
    desk: 'Transfers above {limit} also need Rana. To play her part, open this link in a private window:',
    copy: 'Copy link', copied: 'Copied', loadFailed: 'The bank could not be reached. Reload the page.',
    chatTitle: 'Ask your bank', intro: 'What would you like to know or do?',
    suggestions: ['Where did my money go this month?', 'Freeze my debit card', 'Send 150 dirhams to Layla for dinner'],
    from: 'From', to: 'To', amount: 'Amount', note: 'Note', card: 'Card',
    needsBoth: 'You confirm first, then Rana approves.',
    spent: 'Spent by category',
    deskTitle: 'Transfers waiting for you', deskIntro: 'You are Rana, the joint account holder.',
    deskEmpty: 'Nothing is waiting.', approve: 'Approve', refuse: 'Refuse', approved: 'Approved. The money was sent.',
    refused: 'Refused. No money moved.',
    categories: { groceries: 'Groceries', dining: 'Dining', transport: 'Transport', bills: 'Bills',
      shopping: 'Shopping', income: 'Income', transfer: 'Transfers' } satisfies Record<Category, string>,
    tools: { [GET_ACCOUNTS]: 'Checking your accounts', [LIST_TRANSACTIONS]: 'Reading your transactions',
      [SPENDING_BY_CATEGORY]: 'Adding up your spending', [LIST_PAYEES]: 'Finding the payee',
      [LIST_CARDS]: 'Checking your cards', [FREEZE_CARD]: 'Freeze a card', [UNFREEZE_CARD]: 'Unfreeze a card',
      [TRANSFER_MONEY]: 'Transfer money' } as Record<string, string>,
  },
  ar: {
    bank: 'صفصاف', demo: 'مصرف تجريبي. لا أموال ولا عملاء حقيقيين.', switchLang: 'English', total: 'إجمالي الرصيد',
    cards: 'البطاقات', frozen: 'مجمّدة', active: 'فعّالة', activity: 'آخر الحركات', security: 'الأمان',
    passkeyReady: 'مفتاح المرور جاهز. به تؤكد التحويلات وإلغاء تجميد البطاقة.',
    passkeyMissing: 'أعدّ مفتاح مرور لتأكيد التحويلات وإلغاء تجميد البطاقة.',
    passkeySetUp: 'إعداد مفتاح المرور', passkeyFailed: 'لم يتم إعداد مفتاح المرور. حاول مرة أخرى.',
    desk: 'التحويلات التي تتجاوز {limit} تحتاج أيضًا إلى موافقة رنا. لتجربة دورها، افتح هذا الرابط في نافذة خاصة:',
    copy: 'نسخ الرابط', copied: 'تم النسخ', loadFailed: 'تعذّر الاتصال بالمصرف. أعد تحميل الصفحة.',
    chatTitle: 'اسأل مصرفك', intro: 'ماذا تريد أن تعرف أو تفعل؟',
    suggestions: ['أين ذهبت أموالي هذا الشهر؟', 'جمّد بطاقة الخصم', 'حوّل 150 درهمًا إلى ليلى ثمن العشاء'],
    from: 'من', to: 'إلى', amount: 'المبلغ', note: 'ملاحظة', card: 'البطاقة',
    needsBoth: 'تؤكد أنت أولًا، ثم توافق رنا.',
    spent: 'الإنفاق حسب الفئة',
    deskTitle: 'تحويلات بانتظار موافقتك', deskIntro: 'أنتِ رنا، شريكة الحساب.',
    deskEmpty: 'لا شيء بانتظارك.', approve: 'موافقة', refuse: 'رفض', approved: 'تمت الموافقة وأُرسل المبلغ.',
    refused: 'تم الرفض. لم يتحرك أي مبلغ.',
    categories: { groceries: 'بقالة', dining: 'مطاعم', transport: 'مواصلات', bills: 'فواتير', shopping: 'تسوّق',
      income: 'دخل', transfer: 'تحويلات' } satisfies Record<Category, string>,
    tools: { [GET_ACCOUNTS]: 'مراجعة الحسابات', [LIST_TRANSACTIONS]: 'قراءة الحركات',
      [SPENDING_BY_CATEGORY]: 'جمع الإنفاق', [LIST_PAYEES]: 'البحث عن المستفيد', [LIST_CARDS]: 'مراجعة البطاقات',
      [FREEZE_CARD]: 'تجميد بطاقة', [UNFREEZE_CARD]: 'إلغاء تجميد بطاقة',
      [TRANSFER_MONEY]: 'تحويل أموال' } as Record<string, string>,
  },
};
export type Copy = (typeof COPY)['en'];
