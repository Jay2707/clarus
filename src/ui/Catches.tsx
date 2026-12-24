import { useMemo } from 'react';
import { figures, opensOn, waits } from '../rag/figures';
import type { Kind, Policy } from '../rag/types';
import { Figures, heading } from './bits';

interface Props {
  policy: Policy;
  startsOn: string;
  selected?: string;
  onStart: (date: string) => void;
  onSelect: (id: string) => void;
}

const GROUPS: [Kind, string, string][] = [
  ['limit', 'Capped, shared or conditional', 'You pay whatever is above these lines.'],
  ['duty', 'What you must do', 'Miss one of these and a good claim can still fail.'],
  ['exclusion', 'Never paid', 'No waiting period ends these.'],
];

const day = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Catches({ policy, startsOn, selected, onStart, onSelect }: Props) {
  const today = new Date();
  const [y, m, d] = startsOn.split('-').map(Number);
  const start = y > 1900 && m && d ? new Date(y, m - 1, d) : undefined;
  const list = useMemo(() => waits(policy), [policy]);
  const base = start ?? today;
  const rows = list.map((w) => ({ ...w, opens: opensOn(base, w) })).sort((a, b) => +a.opens - +b.opens);
  const end = Math.max(...rows.map((r) => +r.opens), +today);
  const span = end - +base || 1;
  const at = (t: number) => Math.min(100, Math.max(0, ((t - +base) / span) * 100));

  return (
    <>
      {rows.length > 0 && (
        <section className="calendar">
          <h2>When cover opens</h2>
          <label htmlFor="start" className="field">First day of your first policy</label>
          <input id="start" type="date" value={startsOn} onChange={(e) => onStart(e.target.value)} />
          <ul className={start ? 'waits' : 'waits undated'}>
            {rows.map(({ clause, opens, amount, unit }) => {
              const open = start && opens <= today;
              return (
                <li key={clause.id}>
                  <button type="button" aria-pressed={selected === clause.id} onClick={() => onSelect(clause.id)}>
                    <span className="wait-name"><span className="no">{clause.id}</span> {clause.lead ? clause.text.replace(/[;.]$/, '') : heading(clause)}</span>
                    <span className="wait-when">{!start ? `after ${amount} ${unit}s` : open ? `open since ${day(opens)}` : `opens ${day(opens)}`}</span>
                    <span className={open ? 'track open' : 'track'}>
                      <span style={{ width: `${at(+opens)}%` }} />
                      {start && start <= today && <i style={{ left: `${at(+today)}%` }} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {start && <p className="quiet">The upright line is today. A break in cover usually starts these again, so check your renewal dates.</p>}
        </section>
      )}
      {GROUPS.map(([kind, title, blurb]) => {
        const clauses = policy.clauses.filter((c) => c.kind === kind);
        if (!clauses.length) return null;
        return (
          <section key={kind} className="group">
            <h2>{title} <span className="count">{clauses.length}</span></h2>
            <p className="quiet">{blurb}</p>
            <ul className="catches">
              {clauses.map((c) => (
                <li key={c.id}>
                  <button type="button" aria-pressed={selected === c.id} onClick={() => onSelect(c.id)}>
                    {kind !== 'exclusion' && <span className="figure">{figures(c.text)[0] ?? ''}</span>}
                    <span><strong><span className="no">{c.id}</span> {heading(c)}</strong><span className="wording">{c.lead} <Figures text={c.text} /></span></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="quiet">Sorted by rules that read the wording, not by a person. A clause can land in the wrong group, so open anything that matters to you.</p>
    </>
  );
}
