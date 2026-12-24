import { useRef, useState, type DragEvent } from 'react';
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

// Shortened from real clauses of the sample health policy.
const CASES = [
  {
    name: 'Cataract', clause: '3.4', promise: 'Day care treatment, including cataract surgery',
    catches: [['6.3', 'Not in the first 24 months'], ['5.2', 'At most ₹40,000 per eye'], ['5.8', 'Less 10% outside the network']],
  },
  {
    name: 'Having a baby', clause: '3.9', promise: 'The delivery of a child, including by caesarean section',
    catches: [['6.5', 'Not in the first 24 months'], ['5.5', 'At most ₹35,000 for a normal delivery'], ['5.5', 'At most ₹50,000 for a caesarean']],
  },
  {
    name: 'Private room', clause: '3.1', promise: 'Room rent, nursing and doctors’ fees during your stay',
    catches: [['5.1', 'Room rent up to 1% of the sum insured a day'], ['5.1', 'Above that, doctors’ fees are cut in proportion'], ['5.9', 'Nothing for gloves, masks or syringes']],
  },
];

// What the app returns for this question on the sample health policy, without the weaker matches.
const EXAMPLE: Node[] = [
  { id: '3.9', label: 'Maternity', side: 'give', why: 'Close in meaning' },
  { id: '3.10', label: 'Newborn baby', side: 'give', why: 'Close in meaning' },
  { id: '6.5', label: 'Nothing for 24 months', side: 'take', why: 'Close in meaning' },
  { id: '5.5', label: 'At most ₹35,000, or ₹50,000 for a caesarean', side: 'take', why: 'Clause 3.9 points to it', from: '3.9' },
];

const pct = (x: number) => Math.round(x * 100);
const { scores, questions } = results.travel;
const RESULTS: [string, number][] = [
  ['Exact words', pct(scores[0].complete)],
  ['Meaning, the usual method', pct(scores[1].complete)],
  ['Clarus, following the links', pct(scores[3].complete)],
];

export function Landing({ busy, error, connected, onSample, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(0);
  const shown = CASES[open];
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) onFile(file);
  };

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
          <p>Ask your insurance policy a question. Clarus finds the clause that pays, then the limits, waits and exclusions that cut it down.</p>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>Read my policy</button>
            <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
            <span>{connected ? 'Your PDF is never uploaded or saved. Claude is sent only your question and the clauses found.' : 'Your PDF is never uploaded or saved.'}</span>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="or">
            <span>Or open a sample</span>
            {SAMPLES.map((s) => <button key={s.id} type="button" className="plain" disabled={busy} onClick={() => onSample(s)}>{s.label}</button>)}
          </div>
        </div>

        <div className="deed">
          <div className="cases" role="group" aria-label="Examples from the sample health policy">
            {CASES.map((c, i) => <button key={c.name} type="button" aria-pressed={i === open} onClick={() => setOpen(i)}>{c.name}</button>)}
          </div>
          <div className="terms" key={open} aria-live="polite">
            <p className="said">The policy pays for</p>
            <p className="promise">{shown.promise}<span className="cl">{shown.clause}</span></p>
            <p className="said">Then takes back</p>
            <ol>{shown.catches.map(([clause, text]) => <li key={text}>{text}<span className="cl">{clause}</span></li>)}</ol>
          </div>
        </div>
      </section>

      <section className="band">
        <h2>The catch is rarely beside the promise</h2>
        <p className="lede">Most document chatbots return the passage that looks most like your question. Clarus also follows the policy’s own cross-references and defined terms, so one clause leads to the next. Here the maternity clause, 3.9, leads to the cap in 5.5.</p>
        <Trace question="We are expecting a baby. What will the policy pay?" nodes={EXAMPLE} />
      </section>

      <section className="band sheet proof">
        <div>
          <h2>Measured on a policy it was not tuned on</h2>
          <p className="lede">An answer that misses one limit is wrong, so a question scores only when every clause that matters was found.</p>
          <p className="quiet">{questions} questions on the sample travel policy, {questions - 5} of them answerable. A small set, written for this project. You can run it yourself in the Proof tab.</p>
        </div>
        <ul>
          {RESULTS.map(([name, share], i) => (
            <li key={name} className={i === 2 ? 'best' : ''}><span>{name}</span><b>{share}%</b><i style={{ width: `${share}%` }} /></li>
          ))}
        </ul>
      </section>

      <footer className="band">
        <div>
          <h2>Clarus keeps nothing about you</h2>
          <p>There is no server, account or tracking. The PDF is read inside this tab, and closing it clears everything. If you connect Claude, only your question and the clauses found are sent, with emails, phone numbers and ID numbers masked. Names are not masked, and Anthropic’s own data terms apply.</p>
        </div>
        <p className="small">A reading aid, not legal or financial advice. The sample insurers are fictional.</p>
      </footer>
    </main>
  );
}
