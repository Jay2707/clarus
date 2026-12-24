import { splitFigures } from '../rag/figures';
import { TAKES, type Clause, type Kind, type Via } from '../rag/types';

export const KIND: Record<Kind, string> = {
  grant: 'Pays',
  exclusion: 'Never pays',
  wait: 'Not yet',
  limit: 'Capped or shared',
  duty: 'You must',
  definition: 'Definition',
  info: 'Other',
};

export const side = (kind: Kind) => (kind === 'grant' ? 'give' : TAKES.has(kind) ? 'take' : 'neutral');

export function reason(via: Via): string {
  switch (via.how) {
    case 'named': return 'You named it';
    case 'match': return 'Close in meaning';
    case 'cites': return `Clause ${via.from} points to it`;
    case 'cited-by': return `It refers back to ${via.from}`;
    default: return `Defines a term in ${via.from}`;
  }
}

/** Clause wording with every amount, percentage and time limit marked. */
export const Figures = ({ text }: { text: string }) => (
  <>{splitFigures(text).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
);

export const heading = (c: Clause) => c.title || c.section.replace(/^[\d.]+ /, '') || `Page ${c.page}`;

interface EntryProps {
  clause: Clause;
  note?: string;
  selected: boolean;
  onSelect: (id: string) => void;
}

export function Entry({ clause, note, selected, onSelect }: EntryProps) {
  return (
    <li className={`entry ${side(clause.kind)}`}>
      <button type="button" aria-pressed={selected} onClick={() => onSelect(clause.id)}>
        <span className="entry-head">
          <span className="no">{clause.id}</span>
          <strong>{heading(clause)}</strong>
          <span className="kind">{KIND[clause.kind]}</span>
        </span>
        <span className="wording">
          {clause.lead && <span className="lead">{clause.lead} </span>}
          <Figures text={clause.text} />
        </span>
        {note && <span className="note">{note}, page {clause.page}</span>}
      </button>
    </li>
  );
}
