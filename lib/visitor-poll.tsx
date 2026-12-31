import { useEffect, useState } from 'react';

/**
 * A one-question poll for returning visitors, counted with GoatCounter events.
 *
 * Shown from a visitor's second day on the site (tracked in this browser's localStorage
 * only), a few seconds after the page loads, and never again once it is answered or
 * closed, or after it has been ignored on MAX_SHOWS page loads. Each answer is a GoatCounter
 * event at `poll/<POLL_ID>/<option id>`. Also counted, once per browser: `poll/<POLL_ID>/shown`
 * (first time it appears), `poll/<POLL_ID>/dismissed` (closed with ×) and
 * `poll/<POLL_ID>/ignored` (shown MAX_SHOWS times with no answer), so the dashboard gives the
 * response rate too.
 *
 * To run a new poll, change POLL_ID (everyone who saw the old one sees the new one once).
 */
export const POLL_ID = '2026-12-use';
const QUESTION = 'What do you mainly use this site for?';
const OPTIONS: { id: string; label: string }[] = [
  { id: 'research', label: 'Research' },
  { id: 'giving', label: 'Grantmaking or donating' },
  { id: 'journalism', label: 'Journalism or writing' },
  { id: 'curious', label: 'Just curious' },
];
export const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSceNe8T97Z36LvBmepyid68MYbyairBvZucnZFlREGROSBOZA/viewform';

const VISITS_KEY = 'eagd-visits';
const pollKey = (id: string) => `eagd-poll-${id}`;
const seenKey = (id: string) => `eagd-poll-${id}-shows`;
const SHOW_DELAY_MS = 4000;
const MAX_SHOWS = 3; // stop asking someone who has ignored it on this many page loads

type GoatCounter = { count: (v: { path: string; title?: string; event?: boolean }) => void };

/** Send a GoatCounter event, waiting up to ~10 s for its async script to load. */
function countEvent(name: string, tries = 20) {
  const gc = (window as unknown as { goatcounter?: GoatCounter }).goatcounter;
  if (gc && typeof gc.count === 'function') {
    gc.count({ path: `poll/${POLL_ID}/${name}`, title: QUESTION, event: true });
  } else if (tries > 0) {
    setTimeout(() => countEvent(name, tries - 1), 500);
  }
}

/** Record today's visit and return how many distinct days this browser has visited. */
function recordVisitDay(): number | null {
  try {
    const d = new Date(); // the visitor's local date, not UTC
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const raw = localStorage.getItem(VISITS_KEY);
    const v = raw ? JSON.parse(raw) as { first: string; last: string; days: number } : null;
    const next = !v ? { first: today, last: today, days: 1 }
      : v.last === today ? v
      : { ...v, last: today, days: (v.days || 1) + 1 };
    localStorage.setItem(VISITS_KEY, JSON.stringify(next));
    return next.days;
  } catch {
    return null; // storage blocked: never show the poll
  }
}

const remember = (value: string) => { try { localStorage.setItem(pollKey(POLL_ID), value); } catch { /* ignore */ } };

export default function VisitorPoll() {
  const [state, setState] = useState<'hidden' | 'asking' | 'thanks'>('hidden');

  useEffect(() => {
    const days = recordVisitDay();
    if (days === null || days < 2) return;
    let shows = 0;
    try {
      if (localStorage.getItem(pollKey(POLL_ID))) return;
      shows = Number(localStorage.getItem(seenKey(POLL_ID))) || 0;
    } catch { return; }
    if (shows >= MAX_SHOWS) { remember('ignored'); countEvent('ignored'); return; }
    const t = setTimeout(() => {
      setState('asking');
      try { localStorage.setItem(seenKey(POLL_ID), String(shows + 1)); } catch { /* ignore */ }
      if (shows === 0) countEvent('shown');
    }, SHOW_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  const answer = (id: string) => { countEvent(id); remember('answered'); setState('thanks'); };
  const close = () => {
    if (state === 'asking') { countEvent('dismissed'); remember('dismissed'); }
    setState('hidden');
  };

  if (state === 'hidden') return null;
  return (
    <aside className="visitor-poll" role="dialog" aria-label="Visitor poll" aria-live="polite">
      <button type="button" className="vp-close" onClick={close} aria-label="Close">×</button>
      {state === 'asking' ? (
        <>
          <p className="vp-question">{QUESTION}</p>
          <div className="vp-options">
            {OPTIONS.map(o => (
              <button key={o.id} type="button" className="vp-option" onClick={() => answer(o.id)}>{o.label}</button>
            ))}
          </div>
          <p className="vp-note">
            Anonymous. Something else? <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer">Tell us in the feedback form</a>.
          </p>
        </>
      ) : (
        <>
          <p className="vp-question">Thanks!</p>
          <p className="vp-note vp-note-thanks">
            Anything we could do better? <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" onClick={() => setState('hidden')}>Share feedback</a>.
          </p>
        </>
      )}
      <style jsx>{`
        .visitor-poll {
          position: fixed; right: 20px; bottom: 20px; z-index: 1000;
          width: 320px; box-sizing: border-box; padding: 16px 18px 14px;
          background: #fff; border: 1px solid #e5e7eb; border-radius: 12px;
          box-shadow: 0 10px 30px rgba(15, 23, 42, 0.15);
          color: #1a202c; animation: vp-in 0.25s ease-out;
        }
        @keyframes vp-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .visitor-poll { animation: none; } }
        @media (max-width: 640px) {
          .visitor-poll { left: 12px; right: 12px; bottom: 12px; width: auto; }
        }
        .vp-close {
          position: absolute; top: 6px; right: 8px; width: 32px; height: 32px;
          border: none; background: none; font-size: 22px; line-height: 1; color: #64748b;
        }
        .vp-close:hover { color: #1a202c; }
        .vp-question { margin: 0 28px 12px 0; font-size: 16px; font-weight: 600; line-height: 1.35; }
        .vp-options { display: flex; flex-direction: column; gap: 6px; }
        .vp-option {
          text-align: left; padding: 8px 12px; font: inherit; font-size: 14px; color: #1a202c;
          background: #fff; border: 1px solid #d1d5db; border-radius: 8px;
        }
        .vp-option:hover, .vp-option:focus-visible { border-color: #10b981; background: #ecfdf5; outline: none; }
        .vp-note { margin: 12px 0 0; font-size: 12.5px; color: #64748b; line-height: 1.4; }
        .vp-note-thanks { margin-top: 0; font-size: 14px; color: #4b5563; }
        .vp-note a { color: #3a6ea5; }
      `}</style>
    </aside>
  );
}
