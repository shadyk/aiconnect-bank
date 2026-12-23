// The bank's page: balances, cards, activity and security beside the assistant, which answers on the visitor's own AI
// account through TensorPass AI Connect.

import { startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import { AiConnect } from '@tensorpass/aiconnect';
import { AiChatInline, AiConnectProvider } from '@tensorpass/aiconnect-react';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@tensorpass/aiconnect-react/styles.css';
import './fonts.ts';
import './bank.css';
import { COSIGN_ABOVE } from '../shared/bankTools.ts';
import type { BankState } from '../shared/bankTools.ts';
import { post } from './api.ts';
import { approvalPolicy, bankTools, GUARDS, SYSTEM } from './assistant.ts';
import { approvalDetails, toolResults } from './chatCards.tsx';
import { COPY, langOf, money, setPageLanguage, shortDate } from './copy.ts';
import type { Copy, Lang } from './copy.ts';

const lang = langOf(window.location.search);
setPageLanguage(lang);

const siteKey = (import.meta.env.VITE_TENSORPASS_SITE_KEY as string | undefined) || undefined;
const client = new AiConnect({ siteKey, signInCallback: '/callback.html' });

interface PartProps { state: BankState; copy: Copy; lang: Lang }

function Balances({ state, copy, lang: language }: PartProps) {
  const total = state.accounts.reduce((sum, { balance }) => sum + balance, 0);
  return (
    <section className="balances" aria-label={copy.total}>
      <p>{copy.total}</p>
      <strong data-testid="total"><bdi>{money(total, language)}</bdi></strong>
      <ul>
        {state.accounts.map(({ id, name, balance }) => (
          <li key={id} data-testid={id}><span>{name[language]}</span><bdi>{money(balance, language)}</bdi></li>
        ))}
      </ul>
    </section>
  );
}

function Cards({ state, copy, lang: language }: PartProps) {
  return (
    <section>
      <h2>{copy.cards}</h2>
      <ul className="cards">
        {state.cards.map((card) => (
          <li key={card.id} data-testid={card.id} data-frozen={card.frozen}>
            <span>{card.name[language]}</span><bdi dir="ltr">•• {card.last4}</bdi>
            <em>{card.frozen ? copy.frozen : copy.active}</em>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Activity({ state, copy, lang: language }: PartProps) {
  return (
    <section>
      <h2>{copy.activity}</h2>
      <ul className="activity">
        {state.transactions.map(({ id, description, category, date, amount }) => (
          <li key={id}>
            <span>{description[language]}</span>
            <small>{copy.categories[category]} · {shortDate(date, language)}</small>
            <bdi data-in={amount > 0}>{money(amount, language)}</bdi>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Security({ state, copy, lang: language, changed }: PartProps & { changed: () => void }) {
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const setUp = async () => {
    setFailed(false);
    try {
      const optionsJSON = await post<PublicKeyCredentialCreationOptionsJSON>('/passkey/register-options');
      await post('/passkey/register', { response: await startRegistration({ optionsJSON }) });
      changed();
    } catch {
      setFailed(true);
    }
  };
  const link = `${window.location.origin}/approver.html?${new URLSearchParams({ lang: language, code: state.deskCode })}`;
  const copyLink = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => undefined);
  return (
    <section className="security">
      <h2>{copy.security}</h2>
      <p>{state.hasPasskey ? copy.passkeyReady : copy.passkeyMissing}</p>
      {state.hasPasskey ? null : <button type="button" onClick={() => void setUp()}>{copy.passkeySetUp}</button>}
      {failed ? <p role="alert">{copy.passkeyFailed}</p> : null}
      <p>{copy.desk.replace('{limit}', money(COSIGN_ABOVE, language))}</p>
      <div className="desk-link">
        <input readOnly dir="ltr" aria-label={copy.deskTitle} value={link} onFocus={(event) => event.target.select()} />
        <button type="button" onClick={() => void copyLink()}>{copied ? copy.copied : copy.copy}</button>
      </div>
    </section>
  );
}

function BankPage() {
  const copy = COPY[lang];
  const [state, setState] = useState<BankState | null>(null);
  const [failed, setFailed] = useState(false);
  const changed = useCallback(() => {
    post<BankState>('/state').then((next) => {
      setState(next);
      setFailed(false);
    }, () => setFailed(true));
  }, []);
  useEffect(changed, [changed]);
  const tools = useMemo(() => bankTools(changed), [changed]);
  const approval = useMemo(() => approvalPolicy(changed, lang), [changed]);
  const results = useMemo(() => toolResults(lang), []);
  const details = useMemo(() => (state ? approvalDetails(state, lang) : undefined), [state]);
  return (
    <>
      <header>
        <span className="brand">{copy.bank}</span><span className="demo">{copy.demo}</span>
        <a href={lang === 'ar' ? '/' : '/?lang=ar'} lang={lang === 'ar' ? 'en' : 'ar'}>{copy.switchLang}</a>
      </header>
      {failed ? <p role="alert" className="failed">{copy.loadFailed}</p> : null}
      {state ? (
        <main>
          <div className="account">
            <Balances state={state} copy={copy} lang={lang} />
            <Cards state={state} copy={copy} lang={lang} />
            <Activity state={state} copy={copy} lang={lang} />
            <Security state={state} copy={copy} lang={lang} changed={changed} />
          </div>
          <div className="assistant">
            <AiChatInline system={SYSTEM} tools={tools} guards={GUARDS} title={copy.chatTitle} intro={copy.intro}
              suggestions={copy.suggestions} toolLabels={copy.tools} approval={approval} approvalDetails={details}
              renderToolResults={results} credit />
          </div>
        </main>
      ) : null}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><AiConnectProvider client={client} locale={lang}><BankPage /></AiConnectProvider></StrictMode>,
);
