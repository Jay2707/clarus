import { useRef, useState, type FormEvent } from 'react';
import { embed } from '../app/embedder';
import { SAMPLES, TOPICS, type Sample } from '../app/samples';
import { figures } from '../rag/figures';
import { search, type Index, type Search } from '../rag/retrieve';
import type { Clause } from '../rag/types';
import { Figures, heading, side } from './bits';

interface Row { name: string; found: [Search, Search] }
export interface Comparison { other: Index; rows: Row[] }

interface Props {
  index?: Index;
  sample?: Sample;
  value?: Comparison;
  onChange: (value?: Comparison) => void;
  onSelect: (id: string) => void;
  load: (source: Sample | File) => Promise<Index>;
}

async function compare(a: Index, b: Index, topics: { name: string; q: string }[]): Promise<Row[]> {
  const vectors = await embed(topics.map((t) => t.q));
  return topics.map(({ name, q }, i) => ({ name, found: [search(a, q, vectors[i]), search(b, q, vectors[i])] }));
}

export function Compare({ index, sample, value, onChange, onSelect, load }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const others = SAMPLES.filter((s) => s.id !== sample?.id && s.type === (sample?.type ?? 'health'));

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    await work().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong. Try again.'));
    setBusy(false);
  };
  const start = (source: Sample | File) => attempt(async () => {
    const other = await load(source);
    onChange({ other, rows: sample?.type === 'travel' ? [] : await compare(index!, other, TOPICS) });
  });
  const ask = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (!q || busy || !value) return;
    void attempt(async () => {
      onChange({ ...value, rows: [...(await compare(index!, value.other, [{ name: q, q }])), ...value.rows] });
      setText('');
    });
  };
  const status = <div aria-live="polite">{!index ? <p className="quiet">Waiting for this policy to be read…</p> : busy && <p className="quiet">Reading and comparing…</p>}{error && <p className="alert">{error}</p>}</div>;

  if (!value) {
    return (
      <section>
        <h2>Put another policy beside this one</h2>
        <p>Clarus asks both policies the same questions and lines up the clauses that decide each answer. Useful before you renew or switch.</p>
        <div className="actions">
          <button type="button" className="primary" disabled={!index || busy} onClick={() => file.current?.click()}>Choose a PDF</button>
          <input ref={file} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void start(f); }} />
          {others.map((s) => <button key={s.id} type="button" disabled={!index || busy} onClick={() => void start(s)}>{s.label}</button>)}
        </div>
        {status}
      </section>
    );
  }

  const names = [index!.policy.title, value.other.policy.title];
  return (
    <section className="compare">
      <div className="compare-head">
        <h2>Side by side</h2>
        <button type="button" className="plain" onClick={() => onChange(undefined)}>Change policy</button>
      </div>
      <form className="inline" onSubmit={ask}>
        <label htmlFor="both" className="field">Ask both policies</label>
        <input id="both" value={text} maxLength={400} onChange={(e) => setText(e.target.value)} />
        <button className="primary" disabled={!text.trim() || busy}>Ask both</button>
      </form>
      {status}
      {value.rows.map((row, r) => (
        <article key={`${value.rows.length - r}`} className="versus">
          <h3>{row.name}</h3>
          {row.found.map((found, i) => (
            <div key={i}>
              <p className="whose">{names[i]}</p>
              <Side found={found} onSelect={i === 0 ? onSelect : undefined} />
            </div>
          ))}
        </article>
      ))}
      <p className="quiet">These are the closest clauses, not a verdict on which policy is better. Read both before you decide.</p>
    </section>
  );
}

function Side({ found, onSelect }: { found: Search; onSelect?: (id: string) => void }) {
  const likely = found.weak ? [] : found.hits.filter((h) => h.likely && side(h.clause.kind) !== 'neutral').map((h) => h.clause);
  // What is taken back differs between policies far more than the promise does, so it gets the room.
  const shown = [...likely.filter((c) => side(c.kind) === 'take').slice(0, 3), ...likely.filter((c) => side(c.kind) === 'give').slice(0, 1)];
  if (!shown.length) return <p className="quiet">No close match in this policy.</p>;
  return <ul>{shown.map((c) => <Line key={c.id} clause={c} onSelect={onSelect} />)}</ul>;
}

const Line = ({ clause, onSelect }: { clause: Clause; onSelect?: (id: string) => void }) => (
  <li className={side(clause.kind)}>
    <details>
      <summary>
        <span className="no">{clause.id}</span> {heading(clause)}
        <span className="chips">{figures(`${clause.lead} ${clause.text}`).slice(0, 3).map((f) => <b key={f}>{f}</b>)}</span>
      </summary>
      <p className="wording">{clause.lead} <Figures text={clause.text} /></p>
      {onSelect && <button type="button" className="plain" onClick={() => onSelect(clause.id)}>Show on the page</button>}
    </details>
  </li>
);
