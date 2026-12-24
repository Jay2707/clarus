import type { Hit } from '../rag/types';
import { heading, reason, side } from './bits';

export interface Node {
  id: string;
  label: string;
  side: string;
  why: string;
  /** The clause this one was reached from. Empty for a direct match. */
  from?: string;
  faint?: boolean;
}

export const toNode = ({ clause, via, likely }: Hit): Node => ({
  id: clause.id, label: heading(clause), side: side(clause.kind), why: reason(via), from: 'from' in via ? via.from : undefined, faint: !likely,
});

const ROW = 76;

/** The path from the question to each clause: direct matches first, then what those clauses link to. */
export function Trace({ question, nodes, selected, onSelect }: { question: string; nodes: Node[]; selected?: string; onSelect?: (id: string) => void }) {
  const matches = nodes.filter((n) => !n.from);
  const links = nodes.filter((n) => n.from);
  const height = Math.max(matches.length, links.length, 2) * ROW;
  const y = (list: Node[], i: number) => ((i + 0.5) * height) / list.length;
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;

  const column = (list: Node[], left: number) =>
    list.map((n, i) => {
      const body = <><span className="no">{n.id}</span> <strong>{n.label}</strong><small>{n.why}</small></>;
      const props = { className: `node ${n.side}${n.faint ? ' faint' : ''}`, style: { left: `${left}%`, top: y(list, i) } };
      return onSelect ? (
        <button key={n.id} type="button" {...props} aria-pressed={selected === n.id} onClick={() => onSelect(n.id)}>{body}</button>
      ) : (
        <div key={n.id} {...props}>{body}</div>
      );
    });

  return (
    <div className="scroll" tabIndex={0} role="group" aria-label="Path from the question to each clause">
      <div className="trace" style={{ height }}>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {matches.map((n, i) => <path key={n.id} className={n.faint ? 'faint' : ''} d={curve(22, height / 2, 32, y(matches, i))} />)}
          {links.map((n, i) => {
            const at = matches.findIndex((m) => m.id === n.from);
            return at >= 0 && <path key={n.id} className="link" d={curve(61, y(matches, at), 71, y(links, i))} />;
          })}
        </svg>
        <p className="node start" style={{ top: height / 2 }}>{question.length > 90 ? `${question.slice(0, 90)}…` : question}</p>
        {column(matches, 32)}
        {column(links, 71)}
      </div>
    </div>
  );
}
