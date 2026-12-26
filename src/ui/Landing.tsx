import { useEffect, useRef, useState, type DragEvent, type FocusEvent, type FormEvent, type ReactNode } from 'react';
import results from '../../evals/results.json';
import answer from '../assets/answer.webp';
import { MODEL_BYTES } from '../app/embedder';
import { WAITS } from '../app/home';
import { SAMPLES, type Sample } from '../app/samples';
import type { Task } from '../rag/answer';
import { opensOn } from '../rag/figures';
import { curl } from './curl';
import { Curl, HOLD, Stage } from './Stage';

interface Props {
  busy: boolean;
  error?: string;
  connected: boolean;
  /** Opens a sample, and asks it something straight away if given a question or letter. */
  onSample: (sample: Sample, task?: Task, input?: string) => void;
  onFile: (file: File) => void;
}

const [health, budget] = SAMPLES;

const pct = (x: number) => Math.round(x * 100);
const { scores, questions } = results.travel;
const RESULTS: [string, number][] = [
  ['Exact words', pct(scores[0].complete)],
  ['Meaning, the usual method', pct(scores[1].complete)],
  ['Clarus, following the links', pct(scores[4].complete)],
];

const STEPS = [
  ['Read', 'pdf.js pulls out the text. Clarus rebuilds the outline, so “(b) hernia” keeps the sentence that introduces it.'],
  ['Sort', 'Rules mark each clause as one that pays, never pays, makes you wait, sets a cap or gives you a duty.'],
  ['Match', 'A small language model in your browser finds the clauses closest in meaning, with a nudge for exact words. A second one rereads the best 16 beside your question.'],
  ['Follow', 'It then opens the clauses those ones cite, the ones that cite them, and the terms they define.'],
  ['Check', 'If you connect Claude, code checks every quote and figure it writes against the clause it names.'],
];

const QUESTIONS: [string, string][] = [
  ['Will it read my insurer’s policy?', 'If the PDF has real text, usually. It was tried by hand on nine insurers’ PDFs. Standard health wordings read well. Benefit tables, long endorsement lists and some multi-column layouts do not. There is no accuracy figure for real policies yet.'],
  ['Can it read a scan or a photo?', 'No. Clarus tells you when a PDF has no readable text. Ask your insurer for the original file.'],
  ['Can it tell me if my claim will be paid?', 'No. It shows the clauses that decide it, so you can read them and ask better questions. It is a reading aid, not legal or financial advice.'],
  ['Do I need a Claude account?', 'No. Finding the clauses needs no account or key. Connecting Claude adds a written answer on top. If you use an API key, Anthropic bills it for those answers.'],
  ['Why does the first question take a moment?', `Your browser first loads two reading models, about ${Math.round(MODEL_BYTES / 1e6)} MB. They run on your device, so your policy does not have to leave it.`],
  ['Which languages does it read?', 'English only for now.'],
];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** A page of the site. The page before is turned over to show it, so it waits underneath. The anchor marks where it is fully open. */
const Page = ({ id, className, children }: { id: string; className: string; children: ReactNode }) => (
  <div className={`leaf ${className}`}>
    <i id={id} className="anchor" />
    <i className="cast" />
    <section className="band">{children}</section>
    <Curl />
  </div>
);

/** Turns each page over as its end scrolls up the screen. */
function turn(leaves: HTMLElement[]) {
  leaves.slice(1).forEach((next, i) => {
    const leaf = leaves[i];
    const p = Math.min(1, Math.max(0, 1 - leaf.getBoundingClientRect().bottom / innerHeight));
    const [cast, sheet, roll] = ['.cast', '.band, .pin', '.curl'].map((part) => leaf.querySelector<HTMLElement>(part)!);
    const turning = p > 0 && p < 1;
    leaf.classList.toggle('turning', turning);
    next.style.setProperty('--in', p.toFixed(3));
    if (!turning) return sheet.style.removeProperty('clip-path');
    const { angle, depth, radius, resting, flat, front, back } = curl(leaf.clientWidth, innerHeight, p);
    sheet.style.clipPath = flat;
    (roll.children[0] as HTMLElement).style.clipPath = front;
    (roll.children[1] as HTMLElement).style.clipPath = back;
    for (const el of [cast, roll]) for (const [name, value] of [['--angle', `${180 - angle}deg`], ['--depth', `${depth}px`], ['--radius', `${radius}px`], ['--resting', `${resting}px`]]) el.style.setProperty(name, value);
  });
}

/** Controls can be under the page before, or on a part that has been turned over. This brings one into the open. */
function reveal(el: HTMLElement) {
  const act = el.closest<HTMLElement>('.act');
  const stage = act?.closest<HTMLElement>('.stage:not(.still)');
  if (act && stage) return scrollTo({ top: (Number(act.dataset.at) / 4) * (stage.offsetHeight - HOLD * innerHeight), behavior: 'instant' });
  const leaf = el.closest<HTMLElement>('.leaf');
  if (!leaf) return;
  const box = el.getBoundingClientRect();
  const start = leaf.querySelector('.anchor')!.getBoundingClientRect().top;
  const [open, turns] = [start - 64, leaf.getBoundingClientRect().bottom - innerHeight];
  const clear = open <= 0 && turns >= 0 && box.top > 72 && box.bottom < innerHeight;
  const inside = box.top - leaf.querySelector('.band')!.getBoundingClientRect().top;
  // Even when it is in the open, a scroll still under way could cover it, so stop here.
  scrollTo({ top: scrollY + (clear ? 0 : Math.max(open, Math.min(turns, start + inside - innerHeight / 3))), behavior: 'instant' });
}

/** Keyboard users must see what they have reached. */
function uncover({ target }: FocusEvent<HTMLElement>) {
  // A date field does not match :focus-visible, because the focus is on a part inside it.
  if (!target.matches(':focus-visible, input')) return;
  reveal(target);
  // On a busy machine a scroll that was under way can still land after this, so look again.
  requestAnimationFrame(() => requestAnimationFrame(() => target === document.activeElement && reveal(target)));
}

export function Landing({ busy, error, connected, onSample, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [text, setText] = useState('');
  const page = useRef<HTMLElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const leaves = [...page.current!.querySelectorAll<HTMLElement>('.stage, .leaf')];
    const go = () => turn(leaves);
    go();
    addEventListener('scroll', go, { passive: true });
    addEventListener('resize', go);
    return () => (removeEventListener('scroll', go), removeEventListener('resize', go));
  }, []);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) onFile(file);
  };
  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && !busy) onSample(health, 'question', text.trim());
  };

  return (
    <main
      ref={page}
      className={over ? 'landing over' : 'landing'}
      onFocus={uncover}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={drop}
    >
      <i id="top" className="anchor" />
      <Stage question={health.suggestions[2]} busy={busy} onAnswer={() => onSample(health, 'question', health.suggestions[2])}>
        <h1>See what your policy takes back</h1>
        <div>
          <p>Ask your insurance policy a question. Clarus finds the clause that pays, then the limits, waits and exclusions that cut it down.</p>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>Read my policy</button>
            <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
            <span>{connected ? 'Your PDF is never uploaded or saved. Claude is sent only your question and the clauses found.' : 'Your PDF is never uploaded or saved.'}</span>
          </div>
          <div className="or">
            <span>Or open a sample</span>
            {SAMPLES.map((s) => <button key={s.id} type="button" className="plain" disabled={busy} onClick={() => onSample(s)}>{s.label}</button>)}
          </div>
        </div>
      </Stage>

      <Page id="ask" className="canary asking">
        <h2>Now ask it yourself</h2>
        <form onSubmit={ask}>
          <label htmlFor="try" className="field">Ask the sample health policy</label>
          <div className="inline">
            <input id="try" value={text} maxLength={400} placeholder="Is a root canal covered?" onChange={(e) => setText(e.target.value)} />
            <button className="primary" disabled={busy || !text.trim()}>Ask</button>
          </div>
        </form>
        <ul className="suggest">
          {health.suggestions.map((q) => <li key={q}><button type="button" disabled={busy} onClick={() => onSample(health, 'question', q)}>{q}</button></li>)}
        </ul>
        <figure className="window">
          <figcaption>Your answer comes with the page it is on</figcaption>
          <img src={answer} width="2000" height="1206" loading="lazy" alt="Clarus answering whether a cataract operation is covered in the first year. The clauses are on the left and the highlighted policy page is on the right." />
        </figure>
      </Page>

      <Page id="claims" className="green claims">
        <div className="stack">
          <h2>Check a rejection letter</h2>
          <p>Paste the letter. Clarus finds the clauses it turns on, so you can check the insurer’s reason against the wording.</p>
          <div className="reply">
            <p className="post">{budget.letter.split(/(fourteen months|clause 5\.3)/).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</p>
            <p className="turns"><span className="no">5.3</span> We will not pay for the following until <mark>12 months</mark> of continuous cover have passed: … stones in the kidney or gall bladder.</p>
          </div>
          <button type="button" disabled={busy} onClick={() => onSample(budget, 'rejection', budget.letter)}>Check this sample letter</button>
        </div>
        <Calendar />
        <p className="switching">Switching insurer? Open a sample and choose Compare to see two policies side by side.</p>
      </Page>

      <Page id="how" className="dark how">
        <div className="intro">
          <h2>How it works</h2>
          <p>Every step but the last runs inside your browser. There is no server behind Clarus.</p>
        </div>
        <ol className="steps">{STEPS.map(([name, what]) => <li key={name}><h3>{name}</h3><p>{what}</p></li>)}</ol>
        <div className="stack">
          <h2>Tested on a policy it had not seen</h2>
          <p>How often the top eight clauses held everything the answer needs. The set is {questions - 5} answerable questions about the travel policy, written for this project.</p>
          <ul className="shares">
            {RESULTS.map(([name, share], i) => (
              <li key={name} className={i === 2 ? 'best' : ''}><span>{name}</span><b>{share}%</b><i style={{ width: `${share}%` }} /></li>
            ))}
          </ul>
        </div>
        <div className="stack short">
          <h3>Where it falls short</h3>
          <ul>
            <li>The set is small. The lead over the usual method is four questions.</li>
            <li>The usual method found slightly more of the clauses that go against you, 88% to 85%.</li>
            <li>It warned about a weak match on only 4 of 10 off-topic questions.</li>
          </ul>
          <p>You can run the same test yourself: open a sample and choose Proof.</p>
        </div>
      </Page>

      <Page id="questions" className="asked">
        <div className="stack">
          <h2>Clarus keeps nothing about you</h2>
          <p>There is no server, account or tracking. Closing the tab clears everything.</p>
          <dl>
            <dt>Stays in this tab</dt>
            <dd>Your PDF, your questions and letters, the answers and your start date</dd>
            <dt>Sent to Anthropic, only if you connect Claude</dt>
            <dd>Your question or letter and up to eight clauses, with emails, phone numbers and ID numbers masked. Names are not masked, and Anthropic’s own data terms apply.</dd>
          </dl>
        </div>
        <div className="stack">
          <h2>Questions</h2>
          <div>{QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </Page>

      <section className="dark closing">
        <div className="dropzone">
          <h2>Drop your policy here</h2>
          <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>Choose a PDF</button>
          <p>It is read inside this tab and never uploaded or saved.</p>
        </div>
        <footer>
          <div><p className="wordmark">CLARUS</p><p>Latin for clear. It shows what an insurance policy gives and what it takes back.</p></div>
          <div><h3>Sample policies</h3><ul>{SAMPLES.map((s) => <li key={s.id}><button type="button" className="plain" disabled={busy} onClick={() => onSample(s)}>{s.name}</button></li>)}</ul></div>
          <div><h3>On this page</h3><ul>{LINKS.map(([href, name]) => <li key={href}><a href={href}>{name}</a></li>)}</ul></div>
          <p className="small">A reading aid, not legal or financial advice. The sample insurers, policies and letters are fictional.</p>
        </footer>
      </section>
      {error && <p className="alert" role="alert">{error}</p>}
    </main>
  );
}

export const LINKS = [['#ask', 'Ask'], ['#claims', 'Claims'], ['#how', 'How it works'], ['#questions', 'Questions']];

/** The app's calendar in small, on the sample health policy. */
function Calendar() {
  const today = new Date();
  const [value, setValue] = useState(() => iso(new Date(today.getFullYear(), today.getMonth() - 26, 1)));
  const [y, m, d] = value.split('-').map(Number);
  const start = y > 1900 && m && d ? new Date(y, m - 1, d) : today;
  const rows = WAITS.map((w) => ({ ...w, opens: opensOn(start, w) }));
  const end = Math.max(+today, ...rows.map((r) => +r.opens));
  const at = (t: Date) => `${Math.min(100, Math.max(0, ((+t - +start) / (end - +start || 1)) * 100))}%`;
  return (
    <div className="stack">
      <h2>Know when cover opens</h2>
      <p>Most policies make you wait. Enter the day your first policy began and see what the sample health policy pays for by now.</p>
      <div>
        <label htmlFor="began" className="field">First day of your first policy</label>
        <input id="began" type="date" value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <ul className="opens" aria-live="polite">
        {rows.map(({ id, name, opens }) => {
          const open = opens <= today;
          return (
            <li key={id} className={open ? 'give' : 'take'}>
              <b>{name}</b>
              <span>{open ? 'Open since' : 'Opens'} {opens.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              <span className={open ? 'track open' : 'track'}><span style={{ width: at(opens) }} />{start <= today && <i style={{ left: at(today) }} />}</span>
            </li>
          );
        })}
      </ul>
      <p className="quiet">The upright line is today.</p>
    </div>
  );
}
