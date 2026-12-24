/** What a clause does to the policyholder. `grant` gives; exclusion, wait, limit and duty take something back. */
export type Kind = 'grant' | 'exclusion' | 'wait' | 'limit' | 'duty' | 'definition' | 'info';

export const TAKES: ReadonlySet<Kind> = new Set(['exclusion', 'wait', 'limit', 'duty']);

/** A rectangle on a PDF page, in PDF points from the top-left corner. */
export interface Box {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Clause {
  /** "4.2", "6.3(a)", or "p3-2" when the document has no numbering. */
  id: string;
  title: string;
  /** Heading the clause sits under, e.g. "5 Limits and what you pay yourself". */
  section: string;
  /** Parent wording a lettered item depends on ("We will not pay for the following until..."). */
  lead: string;
  text: string;
  kind: Kind;
  page: number;
  boxes: Box[];
  /** Ids of clauses this one points at. */
  refs: string[];
}

export interface Policy {
  title: string;
  pages: number;
  clauses: Clause[];
}

export type Via =
  | { how: 'match' | 'named' }
  | { how: 'cites' | 'cited-by' | 'defines'; from: string };

export interface Hit {
  clause: Clause;
  via: Via;
  bm25: number;
  cosine: number;
  /** Cosine plus weighted, normalised BM25. */
  fused: number;
  /** False for a distant match that only filled a free slot. Shown apart, so it does not skew the count. */
  likely: boolean;
}
