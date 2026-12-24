import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import results from '../../evals/results.json';
import { SAMPLES, type Sample } from '../app/samples';
import { Trace, type Node } from './Trace';

interface Props {
  busy: boolean;
  error?: string;
  connected: boolean;
  onSample: (sample: Sample) => void;
  onFile: (file: File) => void;
}

// Real wording from the sample health policy. The marked parts are what the lens picks out.
const PAGE: [string, string, string, string?, string?][] = [
  ['3.4', 'Day care procedures', 'We will pay for Day Care Treatment, including dialysis, chemotherapy, radiotherapy, lithotripsy and ', 'cataract surgery', 'give'],
  ['5.1', 'Room rent limit', 'Room rent is limited to ', '1% of the Sum Insured per day', 'take'],
  ['5.2', 'Cataract limit', 'Our payment for cataract surgery is limited to ', '₹40,000 per eye', 'take'],
  ['5.7', 'Co-payment for older members', 'If the Insured Person was aged 61 or above when first covered, ', 'You must bear 20%', 'take'],
  ['5.8', 'Non-network co-payment', 'If treatment is taken in a Hospital that is not a Network Provider, ', 'You must bear an additional 10%', 'take'],
  ['6.3', 'Listed conditions', 'We will not pay for the following ', 'until 24 months of continuous cover', 'take'],
  ['8.4', 'Reimbursement', 'You must send the claim form, discharge summary, original bills and test reports ', 'within 30 days of discharge', 'take'],
];

// What the app returns for this question on the sample health policy, without the weaker matches.
const EXAMPLE: Node[] = [
  { id: '3.9', label: 'Maternity', side: 'give', why: 'Close in meaning' },
  { id: '3.10', label: 'Newborn baby', side: 'give', why: 'Close in meaning' },
  { id: '6.5', label: 'Nothing for 24 months', side: 'take', why: 'Close in meaning' },
  { id: '5.5', label: 'At most ₹35,000, or ₹50,000 for a caesarean', side: 'take', why: 'Clause 3.9 points to it', from: '3.9' },
];

const pct = (x: number) => Math.round(x * 100);
const { scores } = results.travel;
const RESULTS = [
  ['Exact words', pct(scores[0].complete)],
  ['Embeddings, the usual RAG', pct(scores[1].complete)],
  ['Clarus, following the links', pct(scores[3].complete)],
] as const;

export function Landing({ busy, error, connected, onSample, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) onFile(file);
  };
  const samples = SAMPLES.map((s) => <button key={s.id} type="button" disabled={busy} onClick={() => onSample(s)}>{s.label}</button>);

  return (
    <main
      className={over ? 'landing over' : 'landing'}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={drop}
    >
      <section className="band hero">
        <div className="pitch">
          <h1>See what your policy takes back</h1>
          <p>Ask your insurance policy a question. Clarus finds the clause that pays, then the limits, waits and exclusions that cut it down, and shows each one on the page.</p>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>Read my policy</button>
            <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
            <span>{connected ? 'Your PDF is never uploaded or saved. Claude is sent only the clauses found.' : 'Your PDF is never uploaded or saved.'}</span>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="or"><span>No policy to hand? Open a sample</span>{samples}</div>
        </div>
        <Lens />
      </section>

      <section className="band">
        <h2>The promise and the catch sit on different pages</h2>
        <p className="lede">A usual document chatbot returns the passage that looks most like your question. Clarus also follows the policy’s own cross-references and defined terms, the way a lawyer reads it.</p>
        <Trace question="We are expecting a baby. What will the policy pay?" nodes={EXAMPLE} />
      </section>

      <section className="band sheet proof">
        <div>
          <h2>Tested on a policy it was not tuned on</h2>
          <p className="lede">An answer that misses one limit is wrong. So the score counts only questions where every clause that matters was found.</p>
          <p className="quiet">{results.travel.questions} questions on the sample travel policy, {results.travel.questions - 5} of them answerable. A small set, written for this project. Run it yourself in the Proof tab.</p>
        </div>
        <ul className="big-bars">
          {RESULTS.map(([name, share], i) => (
            <li key={name} className={i === 2 ? 'best' : ''}><span>{name}</span><b>{share}%</b><i style={{ width: `${share}%` }} /></li>
          ))}
        </ul>
      </section>

      <section className="band private">
        <h2>Clarus keeps nothing about you</h2>
        <dl>
          <div><dt>No server</dt><dd>The PDF is read and searched by a model running in this tab.</dd></div>
          <div><dt>No storage</dt><dd>No account, cookies, tracking or saved files. Close the tab and it is gone.</dd></div>
          <div><dt>Claude is your choice</dt><dd>Connect it and only your question and the clauses found are sent, with emails, phone numbers and ID numbers masked. Names are not masked, and Anthropic’s own data terms apply.</dd></div>
        </dl>
      </section>

      <footer className="band">
        <strong>Clarus</strong>
        <span>A reading aid, not legal or financial advice. The sample insurers are fictional.</span>
      </footer>
    </main>
  );
}

/** A policy page under a magnifier. It visits the marked clauses once by itself, then follows the pointer. */
function Lens() {
  const sheet = useRef<HTMLDivElement>(null);
  const tour = useRef<Animation>(undefined);

  useEffect(() => {
    const el = sheet.current!;
    const box = el.getBoundingClientRect();
    const stops = [...el.querySelectorAll('.under em')].map((m) => {
      const r = m.getClientRects()[0];
      return { '--x': `${r.left - box.left + r.width / 2}px`, '--y': `${r.top - box.top + r.height / 2}px` };
    });
    const path = [stops[0], stops[2], stops[5], stops[3], stops[2]];
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.entries(stops[2]).forEach(([k, v]) => el.style.setProperty(k, v));
      return;
    }
    tour.current = el.animate(path.flatMap((s) => [{ ...s, easing: 'linear' }, { ...s, easing: 'cubic-bezier(.6,0,.3,1)' }]), { duration: 14000, fill: 'forwards' });
    return () => tour.current?.cancel();
  }, []);

  const move = (e: PointerEvent) => {
    const el = sheet.current!;
    const box = el.getBoundingClientRect();
    tour.current?.cancel();
    el.style.setProperty('--x', `${e.clientX - box.left}px`);
    el.style.setProperty('--y', `${e.clientY - box.top}px`);
  };

  const page = (
    <>
      <b className="sheet-title">Shield Gold Health Policy</b>
      {PAGE.map(([id, title, before, mark, side]) => (
        <span key={id} className="para"><b>{id} {title}</b> {before}<em className={side}>{mark}</em>.</span>
      ))}
    </>
  );
  return (
    <figure className="lens" aria-label="A policy page. A magnifier picks out one promise and the six limits placed on it.">
      <div className="paper" ref={sheet} onPointerMove={move} onPointerDown={move} aria-hidden="true">
        <div className="under">{page}</div>
        <div className="glass">{page}</div>
        <div className="rim" />
      </div>
    </figure>
  );
}
