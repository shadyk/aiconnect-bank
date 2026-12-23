// The second person's desk: the large transfers that wait for Rana, the joint account holder.

import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts.ts';
import './bank.css';
import type { DeskRequest } from '../shared/bankTools.ts';
import { post } from './api.ts';
import { COPY, langOf, money, setPageLanguage } from './copy.ts';

const POLL_MS = 2_000;
const lang = langOf(window.location.search);
const code = new URLSearchParams(window.location.search).get('code');
setPageLanguage(lang);

function Desk() {
  const copy = COPY[lang];
  const [requests, setRequests] = useState<DeskRequest[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const read = useCallback(() => (
    post<{ requests: DeskRequest[] }>('/desk', { code })
      .then((answer) => setRequests(answer.requests), (error: Error) => setMessage(error.message))
  ), []);
  useEffect(() => {
    void read();
    const timer = setInterval(() => void read(), POLL_MS);
    return () => clearInterval(timer);
  }, [read]);
  const decide = async (id: string, decision: 'approve' | 'refuse') => {
    setBusy(true);
    try {
      await post('/desk/decide', { code, id, decision });
      setMessage(decision === 'approve' ? copy.approved : copy.refused);
    } catch (error) {
      setMessage((error as Error).message);
    }
    await read();
    setBusy(false);
  };
  return (
    <>
      <header><span className="brand">{copy.bank}</span><span className="demo">{copy.demo}</span></header>
      <main className="desk">
        <h1>{copy.deskTitle}</h1>
        <p>{copy.deskIntro}</p>
        <p role="status">{message}</p>
        {requests.length === 0 ? <p className="empty">{copy.deskEmpty}</p> : null}
        {requests.map(({ id, amount, payee, from, note }) => (
          <section key={id} aria-label={payee.name[lang]}>
            <dl className="summary">
              <dt>{copy.amount}</dt><dd className="summary-amount"><bdi>{money(amount, lang)}</bdi></dd>
              <dt>{copy.to}</dt><dd>{payee.name[lang]}<bdi className="iban" dir="ltr">{payee.iban}</bdi></dd>
              <dt>{copy.from}</dt><dd>{from[lang]}</dd>
              {note ? <><dt>{copy.note}</dt><dd><bdi>{note}</bdi></dd></> : null}
            </dl>
            <button type="button" disabled={busy} onClick={() => void decide(id, 'approve')}>{copy.approve}</button>
            <button type="button" className="quiet" disabled={busy} onClick={() => void decide(id, 'refuse')}>
              {copy.refuse}
            </button>
          </section>
        ))}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Desk /></StrictMode>);
