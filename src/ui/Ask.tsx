import { useState, type FormEvent } from 'react';
import { checkPoints, newFigures, type Answer, type Check, type Task } from '../rag/answer';
import type { Search } from '../rag/retrieve';
import type { Policy } from '../rag/types';
import { Entry, KIND, reason, side } from './bits';
import { toNode, Trace } from './Trace';

export interface Result {
  id: number;
  task: Task;
  input: string;
  search: Search;
  /** Time to search the index, without embedding the question. */
  ms: number;
  writing: boolean;
  answer?: Answer;
  error?: string;
}

interface Props {
  policy: Policy;
  suggestions: string[];
  sampleLetter?: string;
  results: Result[];
  current?: Result;
  busy: boolean;
  error?: string;
  connected: boolean;
  selected?: string;
  onAsk: (task: Task, input: string) => void;
  onStop: () => void;
  onOpen: (id: number) => void;
  onConnect: () => void;
  onSelect: (id: string) => void;
}

export function Ask(props: Props) {
  const [task, setTask] = useState<Task>('question');
  const [text, setText] = useState('');
  const { busy, results, current, onAsk } = props;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    onAsk(task, text.trim());
    if (task === 'question') setText('');
  };

  return (
    <>
      <form className="ask" onSubmit={submit}>
        <div className="modes" role="radiogroup" aria-label="What do you want to do?">
          {(['question', 'rejection'] as const).map((t) => (
            <label key={t}>
              <input type="radio" name="task" checked={task === t} onChange={() => (setTask(t), setText(''))} />
              {t === 'question' ? 'Ask a question' : 'Check a rejection'}
            </label>
          ))}
        </div>
        <label htmlFor="question" className="field">
          {task === 'question' ? 'What do you want to know?' : 'Paste what the insurer wrote'}
        </label>
        <textarea
          id="question"
          rows={task === 'question' ? 2 : 6}
          value={text}
          maxLength={6000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && task === 'question') submit(e);
          }}
        />
        <div className="ask-row">
          <button className="primary" disabled={!text.trim() || busy}>{task === 'question' ? 'Find the clauses' : 'Check the rejection'}</button>
          {task === 'rejection' && props.sampleLetter && (
            <button type="button" className="plain" onClick={() => setText(props.sampleLetter!)}>Use an example letter</button>
          )}
        </div>
        {task === 'question' && !current && (
          <ul className="suggest" aria-label="Example questions">
            {props.suggestions.map((s) => (
              <li key={s}><button type="button" disabled={busy} onClick={() => onAsk(task, s)}>{s}</button></li>
            ))}
          </ul>
        )}
        <div aria-live="polite">{busy && <p className="quiet finding">Finding the clauses…</p>}</div>
      </form>

      {props.error && <p className="alert" role="alert">{props.error}</p>}
      {current && <Findings key={current.id} {...props} result={current} />}

      {results.length > 1 && (
        <section className="earlier">
          <h3>Earlier on this policy</h3>
          <ul>
            {results.filter((r) => r !== current).map((r) => (
              <li key={r.id}><button type="button" onClick={() => props.onOpen(r.id)}>{r.input.length > 110 ? `${r.input.slice(0, 110)}…` : r.input}</button></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const VERDICT: Record<Answer['verdict'], string> = {
  covered: 'Covered',
  covered_with_limits: 'Covered, with limits',
  not_covered: 'Not covered',
  not_stated: 'Policy does not say',
  rejection_holds: 'Rejection holds up',
  rejection_disputable: 'Worth disputing',
};

const CHECK: Record<Check, string> = {
  ok: 'Quote found in the policy',
  'no-clause': 'Cites a clause that was not retrieved. Do not rely on this line.',
  'no-quote': 'Quote not found in that clause. Do not rely on this line.',
  'new-figure': 'Contains a figure that is not in the clause. Check the sum.',
};

function Findings({ result, policy, connected, selected, onSelect, onConnect, onStop }: Props & { result: Result }) {
  const { hits, weak } = result.search;
  const on = (which: string) => hits.filter((h) => h.likely && side(h.clause.kind) === which);
  const [gives, takes, rest] = [on('give'), on('take'), on('neutral')];
  // An empty column would read as "nothing pays for this", which retrieval cannot know. Show the nearest instead.
  const nearest = (which: string) => (on(which).length ? undefined : hits.find((h) => side(h.clause.kind) === which));
  const [maybeGives, maybeTakes] = [nearest('give'), nearest('take')];
  const distant = hits.filter((h) => !h.likely && h !== maybeGives && h !== maybeTakes);
  const list = (rows: typeof hits) => (
    <ul className="entries">
      {rows.map((h) => <Entry key={h.clause.id} clause={h.clause} note={reason(h.via)} selected={selected === h.clause.id} onSelect={onSelect} />)}
    </ul>
  );

  const column = (sure: typeof hits, maybe: typeof hits[number] | undefined, none: string) =>
    sure.length ? list(sure) : maybe ? <><p className="quiet">No close match. This is the nearest, so check whether it applies.</p>{list([maybe])}</> : <p className="quiet">{none}</p>;

  return (
    <article className="findings">
      <h2 className="typed">{result.input.length > 260 ? `${result.input.slice(0, 260)}…` : result.input}</h2>
      {weak && <p className="caution">Nothing in this policy is a close match for that. It may not deal with it at all. These are the nearest clauses.</p>}

      {result.answer && <Written result={result} answer={result.answer} policy={policy} onSelect={onSelect} />}
      {result.writing && (
        <p className="quiet writing" role="status">Claude is reading the {hits.length} clauses below… <button type="button" className="plain" onClick={onStop}>Stop</button></p>
      )}
      {result.error && <p className="alert" role="alert">{result.error}</p>}
      {!result.answer && !result.writing && !connected && (
        <p className="connect"><button type="button" className="plain" onClick={onConnect}>Connect Claude</button> for a plain-language answer written from these clauses.</p>
      )}

      <div className="ledger">
        <section>
          <h3 className="give">In your favour <b>{gives.length}</b></h3>
          {column(gives, maybeGives, 'Nothing found that pays. Try other words before you rely on that.')}
        </section>
        <section>
          <h3 className="take">Against you <b>{takes.length}</b></h3>
          {column(takes, maybeTakes, 'No limit, wait or exclusion found. Check the Catches tab too.')}
        </section>
      </div>
      {rest.length > 0 && <section><h3>Definitions and other terms</h3>{list(rest)}</section>}
      {distant.length > 0 && <details><summary>{distant.length} weaker {distant.length === 1 ? 'match' : 'matches'} that may also matter</summary>{list(distant)}</details>}

      <section>
        <h3>How these clauses were found</h3>
        <Trace question={result.input} nodes={hits.map(toNode)} selected={selected} onSelect={onSelect} />
        <p className="quiet">{policy.clauses.length} clauses searched in {result.ms < 1 ? 'under 1' : Math.round(result.ms)} ms on this device.</p>
      </section>
      <details>
        <summary>Scores</summary>
        <div className="scroll">
          <table>
            <thead><tr><th scope="col">Clause</th><th scope="col">Type</th><th scope="col">Why it is here</th><th scope="col">Meaning</th><th scope="col">Words</th></tr></thead>
            <tbody>
              {hits.map((h) => (
                <tr key={h.clause.id}>
                  <th scope="row">{h.clause.id}</th><td>{KIND[h.clause.kind]}</td><td>{reason(h.via)}</td>
                  <td className="num">{h.cosine.toFixed(2)}</td><td className="num">{h.bm25.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="quiet">Meaning is cosine similarity from the embedding model. Words is the BM25 score. Linked clauses can score low and still decide the outcome.</p>
      </details>
    </article>
  );
}

function Written({ result, answer, policy, onSelect }: { result: Result; answer: Answer; policy: Policy; onSelect: (id: string) => void }) {
  const { hits } = result.search;
  const checks = checkPoints(answer, hits, result.input);
  const sums = newFigures(answer, hits, result.input);
  const [copied, setCopied] = useState('');
  const copy = (what: string, text: string) =>
    navigator.clipboard.writeText(text).then(() => setCopied(what), () => setCopied('failed'));
  const asText = [
    result.input, `${VERDICT[answer.verdict]}. ${answer.summary}`,
    ...answer.points.filter((_, i) => checks[i] === 'ok').map((p) => `- ${p.text} (clause ${p.clause}: "${p.quote}")`),
    `Source: ${policy.title}. Written by AI from the policy wording. Not legal advice.`,
  ].join('\n\n');

  return (
    <section className="written">
      <p className={`stamp ${/^(covered|rejection_disputable)/.test(answer.verdict) ? 'give' : 'take'}`}>{VERDICT[answer.verdict]}</p>
      <p className="summary">{answer.summary}</p>
      {sums.length > 0 && <p className="caution">Worked out, not quoted: {sums.join(', ')}. Check the sum before relying on it.</p>}
      <ol className="points">
        {answer.points.map((p, i) => (
          <li key={i} className={checks[i] === 'ok' ? '' : 'bad'}>
            <p>{p.text}</p>
            <button type="button" className="quote" disabled={checks[i] === 'no-clause'} onClick={() => onSelect(p.clause)}>
              <span className="no">{p.clause}</span> “{p.quote}”
            </button>
            <p className="check">{CHECK[checks[i]]}</p>
          </li>
        ))}
      </ol>
      {answer.ask.length > 0 && <><h3>Ask your insurer in writing</h3><ul className="questions">{answer.ask.map((q) => <li key={q}>{q}</li>)}</ul></>}
      {answer.letter && (
        <><h3>Draft reply</h3><pre className="letter">{answer.letter}</pre>
          <button type="button" onClick={() => copy('letter', answer.letter)}>Copy the reply</button></>
      )}
      <p className="ask-row">
        <button type="button" onClick={() => copy('answer', asText)}>Copy with citations</button>
        <span role="status" className="quiet">{copied === 'failed' ? 'Copying is blocked here' : copied && 'Copied'}</span>
      </p>
      <p className="quiet">Written by AI from the clauses below. Not legal advice.</p>
    </section>
  );
}
