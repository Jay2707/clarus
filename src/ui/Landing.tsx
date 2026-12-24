import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type FocusEvent } from 'react';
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
    catches: [['6.3', 'Not in the first 24 months'], ['5.2', 'At most ₹40,000 per eye'], ['5.8', 'Less 10% outside the network'], ['5.7', 'Less 20% if first covered at 61 or over']],
  },
  {
    name: 'Having a baby', clause: '3.9', promise: 'The delivery of a child, including by caesarean section',
    catches: [['6.5', 'Not in the first 24 months'], ['5.5', 'At most ₹35,000 for a normal delivery'], ['5.5', 'At most ₹50,000 for a caesarean'], ['3.9', 'For up to two living children']],
  },
  {
    name: 'Private room', clause: '3.1', promise: 'Room rent, nursing and doctors’ fees during your stay',
    catches: [['5.1', 'Room rent up to 1% of the sum insured a day'], ['5.1', 'Above that, doctors’ fees are cut in proportion'], ['5.9', 'Nothing for gloves, masks or syringes'], ['5.8', 'Less 10% outside the network']],
  },
];

// What the app returns for this question on the sample health policy, without the weaker matches.
const EXAMPLE: Node[] = [
  { id: '3.9', label: 'Maternity', side: 'give', why: 'Close in meaning' },
  { id: '3.10', label: 'Newborn baby', side: 'give', why: 'Close in meaning' },
  { id: '6.5', label: 'Nothing for 24 months', side: 'take', why: 'Close in meaning' },
  { id: '5.5', label: 'At most ₹35,000, or ₹50,000 for a caesarean', side: 'take', why: 'Clause 3.9 points to it', from: '3.9' },
];

/** Every clause of the sample health policy in order: g gives, t takes back, n does neither. A test keeps it true. */
export const CLAUSES = 'nntnnnnnnnnnnngggggggggggggggggtttttttttttttttttttttgtttttttttttttttttggtggtggtn';
const count = (kind: string) => CLAUSES.split(kind).length - 1;

const pct = (x: number) => Math.round(x * 100);
const { scores, questions } = results.travel;
const RESULTS: [string, number][] = [
  ['Exact words', pct(scores[0].complete)],
  ['Meaning, the usual method', pct(scores[1].complete)],
  ['Clarus, following the links', pct(scores[3].complete)],
];

/** One scroll or key press slides exactly one section into place. Where sections do not stack, scrolling is left alone. */
function slidePages(page: HTMLElement) {
  let frame = 0;
  let sliding = false;
  let last = { at: 0, size: 0 };

  const stacked = () => getComputedStyle(page.firstElementChild!).position === 'sticky' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slide = (e: Event, down: boolean) => {
    const bands = [...page.querySelectorAll<HTMLElement>('.band')];
    if (!stacked()) return;
    e.preventDefault();
    if (sliding) return;
    // A stuck section reports where it is stuck, so add up heights instead.
    const end = document.documentElement.scrollHeight - innerHeight;
    let top = page.offsetTop;
    const stops = bands.map((_, i) => (i ? Math.min((top += bands[i - 1].offsetHeight), end) : 0));
    const from = scrollY;
    const to = down ? stops.find((y) => y > from + 2) : stops.findLast((y) => y < from - 2);
    if (to === undefined) return;
    sliding = true;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(Math.max(now - start, 0) / 800, 1);
      scrollTo(0, from + (to - from) * (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2));
      if (t < 1) frame = requestAnimationFrame(step);
      else sliding = false;
    };
    frame = requestAnimationFrame(step);
  };

  const wheel = (e: WheelEvent) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.target as Element).closest('dialog')) return;
    // A trackpad keeps sending ever smaller events after the fingers lift. Those belong to the slide already made.
    const size = Math.abs(e.deltaY);
    const fresh = e.timeStamp - last.at > 120 || size > last.size + 4;
    last = { at: e.timeStamp, size };
    if (fresh) slide(e, e.deltaY > 0);
    else if (stacked()) e.preventDefault();
  };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('dialog')) return;
    if (['ArrowDown', 'PageDown'].includes(e.key)) slide(e, true);
    if (['ArrowUp', 'PageUp'].includes(e.key)) slide(e, false);
  };
  addEventListener('wheel', wheel, { passive: false });
  addEventListener('keydown', key);
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('wheel', wheel);
    removeEventListener('keydown', key);
  };
}

export function Landing({ busy, error, connected, onSample, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(0);
  const shown = CASES[open];
  const page = useRef<HTMLElement>(null);
  // Each section's graphic plays once, when it comes into view.
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('seen')), { threshold: 0.4 });
    page.current?.querySelectorAll('.play').forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  useEffect(() => slidePages(page.current!), []);
  // Later sections slide over this one, so a control reached with the keyboard could be hidden under them.
  const uncover = (e: FocusEvent<HTMLElement>) => {
    if (e.target.matches(':focus-visible') && getComputedStyle(e.currentTarget).position === 'sticky') scrollTo(0, 0);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) onFile(file);
  };

  return (
    <main
      ref={page}
      className={over ? 'landing over' : 'landing'}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={drop}
    >
      <section className="band hero" onFocus={uncover}>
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

        <div className="form">
          <div className="cases" role="group" aria-label="Examples from the sample health policy">
            {CASES.map((c, i) => <button key={c.name} type="button" aria-pressed={i === open} onClick={() => setOpen(i)}>{c.name}</button>)}
          </div>
          <div className="copies" key={open} aria-live="polite">
            <div className="copy top">
              <p>The policy pays for</p>
              <p className="promise">{shown.promise}</p>
              <span className="cl">{shown.clause}</span>
            </div>
            <ol aria-label="Then takes back">
              {shown.catches.map(([clause, text], i) => <li key={text} className="copy" style={{ '--i': i + 1 } as CSSProperties}>{text}<span className="cl">{clause}</span></li>)}
            </ol>
          </div>
        </div>
      </section>

      <section className="band canary">
        <h2>{count('t')} of {CLAUSES.length} clauses take something back</h2>
        <div className="clauses play" aria-hidden="true">
          {[...CLAUSES].map((kind, i) => <i key={i} className={kind} style={{ '--i': i } as CSSProperties} />)}
        </div>
        <p className="key"><span className="give">{count('g')} give</span><span>One bar for each clause of the sample health policy</span><span className="take">{count('t')} take back</span></p>
      </section>

      <section className="band">
        <h2>One clause leads to the next</h2>
        <p className="lede">Clarus follows the policy’s own cross-references. Here the maternity clause, 3.9, leads to the cap in 5.5.</p>
        <div className="wipe play"><Trace question="We are expecting a baby. What will the policy pay?" nodes={EXAMPLE} /></div>
      </section>

      <section className="band green proof">
        <div>
          <h2>Finds every clause that matters, more often</h2>
          <p className="lede">Share of questions where nothing was missed, on a policy Clarus was not tuned on.</p>
          <p className="quiet">{questions - 5} answerable questions, a small set written for this project. Run it yourself in the Proof tab.</p>
        </div>
        <ul className="play">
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
