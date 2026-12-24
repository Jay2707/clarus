import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type FocusEvent, type FormEvent, type ReactNode } from 'react';
import results from '../../evals/results.json';
import answer from '../assets/answer.webp';
import { MODEL_BYTES } from '../app/embedder';
import { TERMS, WAITS, type Term } from '../app/home';
import { SAMPLES, type Sample } from '../app/samples';
import type { Task } from '../rag/answer';
import { opensOn } from '../rag/figures';
import { Stage } from './Stage';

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
  ['Clarus, following the links', pct(scores[3].complete)],
];

const STEPS = [
  ['Read', 'pdf.js pulls out the text. Clarus rebuilds the outline, so “(b) hernia” keeps the sentence that introduces it.'],
  ['Sort', 'Rules mark each clause as one that pays, never pays, makes you wait, sets a cap or gives you a duty.'],
  ['Match', 'A small language model in your browser finds the clauses closest in meaning, with a nudge for exact words.'],
  ['Follow', 'It then opens the clauses those ones cite, the ones that cite them, and the terms they define.'],
  ['Check', 'If you connect Claude, code checks every quote and figure it writes against the clause it names.'],
];

const QUESTIONS: [string, string][] = [
  ['Will it read my insurer’s policy?', 'If the PDF has real text, usually. It was tried by hand on nine insurers’ PDFs. Standard health wordings read well. Benefit tables, long endorsement lists and some multi-column layouts do not. There is no accuracy figure for real policies yet.'],
  ['Can it read a scan or a photo?', 'No. Clarus tells you when a PDF has no readable text. Ask your insurer for the original file.'],
  ['Can it tell me if my claim will be paid?', 'No. It shows the clauses that decide it, so you can read them and ask better questions. It is a reading aid, not legal or financial advice.'],
  ['Do I need a Claude account?', 'No. Finding the clauses needs no account or key. Connecting Claude adds a written answer on top. If you use an API key, Anthropic bills it for those answers.'],
  ['Why does the first question take a moment?', `Your browser first loads the reading model, about ${Math.round(MODEL_BYTES / 1e6)} MB. It runs on your device, so your policy does not have to leave it.`],
  ['Which languages does it read?', 'English only for now.'],
];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Twelve strips of paper. Each starts where the last one ends and turns a little further, so together they curve. The eye is above them. */
const FOLD = Array.from({ length: 12 }, (_, n) => {
  const hinge = 'rotateX(calc(var(--turn) * -1))';
  const transform = `translateY(-260px) perspective(1000px) translateY(260px) ${`${hinge} translateY(calc(var(--strip) * -1)) `.repeat(n)}${hinge}`;
  return <i key={n} style={{ '--k': n + 1, transform } as CSSProperties} />;
});

/** A sheet that stays put once read to its end, while the next one is laid over it. The anchor marks where it really starts. */
const Band = ({ id, className = '', children }: { id: string; className?: string; children: ReactNode }) => (
  <>
    <i id={id} className="anchor" />
    <section className={`band ${className}`}><div className="fold" aria-hidden="true">{FOLD}</div>{children}</section>
  </>
);

/** A sheet that has stopped can be covered by the next, so a control reached with the keyboard is brought back into the open. */
function uncover(e: FocusEvent<HTMLElement>) {
  const act = e.target.closest<HTMLElement>('.act');
  const stage = act?.closest<HTMLElement>('.stage:not(.still)');
  if (act && stage && e.target.matches(':focus-visible')) return scrollTo({ top: (Number(act.dataset.at) / 4) * (stage.offsetHeight - 2 * innerHeight), behavior: 'instant' });
  const band = e.target.closest<HTMLElement>('.band');
  // A date field does not match :focus-visible, because the focus is on a part inside it.
  if (!band || !e.target.matches(':focus-visible, input')) return;
  const box = e.target.getBoundingClientRect();
  const next = band.nextElementSibling;
  const floor = next?.className === 'anchor' ? next.getBoundingClientRect().top : innerHeight;
  let to = scrollY;
  if (box.top < 72 || box.bottom > Math.min(floor, innerHeight)) {
    const start = band.previousElementSibling!.getBoundingClientRect().top;
    const inside = box.top - band.getBoundingClientRect().top;
    to += Math.min(start + inside - innerHeight / 3, start - (parseFloat(getComputedStyle(band).top) || 0));
  }
  // Even when it is in the open, a scroll still under way could cover it, so stop here.
  scrollTo({ top: to, behavior: 'instant' });
}

export function Landing({ busy, error, connected, onSample, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [text, setText] = useState('');
  const page = useRef<HTMLElement>(null);
  useEffect(() => {
    // Each graphic plays once, when it comes into view.
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('seen')), { threshold: 0.4 });
    page.current!.querySelectorAll('.play').forEach((el) => seen.observe(el));
    // CSS needs each sheet's height to stop it at its end rather than its start.
    const sized = new ResizeObserver((entries) => entries.forEach(({ target }) => (target as HTMLElement).style.setProperty('--h', `${(target as HTMLElement).offsetHeight}px`)));
    page.current!.querySelectorAll('.band').forEach((el) => sized.observe(el));
    return () => (seen.disconnect(), sized.disconnect());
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

      <Band id="tools" className="canary asking">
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
      </Band>

      <Band id="product" className="dark product">
        <div className="intro">
          <h2>The answer, and the page it came from</h2>
          <p>Clauses in your favour stand beside clauses against you. Choose one and it lights up on your own PDF, so you never have to take Clarus’s word for it.</p>
        </div>
        <div className="window"><img src={answer} width="2000" height="1206" loading="lazy" alt="Clarus answering whether a cataract operation is covered in the first year. The clauses are on the left and the highlighted policy page is on the right." /></div>
      </Band>

      <Band id="claims" className="green claims">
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
      </Band>

      <Band id="compare" className="comparing">
        <div className="intro">
          <h2>Two policies, the same questions</h2>
          <p>Before you renew or switch, put the clauses that decide each topic side by side. Both of these samples cover cataract surgery. They do not cover it alike.</p>
        </div>
        <table>
          <thead><tr><th scope="col">Topic</th><th scope="col">{health.name}</th><th scope="col">{budget.name}</th></tr></thead>
          <tbody>{TERMS.map(([topic, a, b]) => <tr key={topic}><th scope="row">{topic}</th><Cell term={a} /><Cell term={b} /></tr>)}</tbody>
        </table>
      </Band>

      <Band id="how" className="dark">
        <div className="intro">
          <h2>How it works</h2>
          <p>Every step but the last runs inside your browser. There is no server behind Clarus.</p>
        </div>
        <ol className="steps">{STEPS.map(([name, what]) => <li key={name}><h3>{name}</h3><p>{what}</p></li>)}</ol>
      </Band>

      <Band id="results" className="proof">
        <div className="stack">
          <h2>Tested on a policy it had not seen</h2>
          <p>How often the top eight clauses held everything the answer needs. The set is {questions - 5} answerable questions about the travel policy, written for this project.</p>
          <ul className="play shares">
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
      </Band>

      <Band id="questions" className="asked">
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
      </Band>

      <Band id="start" className="dark closing">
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
      </Band>
      {error && <p className="alert" role="alert">{error}</p>}
    </main>
  );
}

export const LINKS = [['#tools', 'Ask'], ['#claims', 'Claims'], ['#compare', 'Compare'], ['#how', 'How it works'], ['#results', 'Results'], ['#questions', 'Questions']];

const Cell = ({ term }: { term: Term }) => (
  <td className={/never/i.test(term.main) ? 'take' : ''}><b>{term.main}</b>{term.more && <span>{term.more}</span>}<small>Clause {term.ids.join(', ')}</small></td>
);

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
