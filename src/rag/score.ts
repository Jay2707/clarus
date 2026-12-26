import { search, type Index, type Mode } from './retrieve';
import { TAKES } from './types';

export interface Golden {
  q: string;
  /** Every clause a correct answer depends on. Empty when the policy does not say. */
  need: string[];
}

export interface Score {
  mode: Mode;
  /** Share of needed clauses retrieved. */
  recall: number;
  /** Share of questions where every needed clause was retrieved. */
  complete: number;
  /** Share of needed limits, waits, exclusions and duties retrieved. */
  catches: number;
  /** Mean reciprocal rank of the first needed clause. */
  mrr: number;
  /** How near the top the needed clauses are, among those found. Ragas calls it context precision, and recall context recall. */
  precision: number;
  rows: { need: string[]; got: string[] }[];
  missed: { q: string; missing: string[] }[];
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

export function score(ix: Index, golden: Golden[], vectors: Float32Array[], mode: Mode, scores: number[][] = []): Score {
  const kind = new Map(ix.policy.clauses.map((c) => [c.id, c.kind]));
  const rows = golden.flatMap(({ q, need }, i) => {
    if (!need.length) return [];
    const got = search(ix, q, vectors[i], mode, scores[i]).hits.map((h) => h.clause.id);
    const ranks = got.flatMap((id, at) => (need.includes(id) ? [at + 1] : []));
    return [{ q, need, got, missing: need.filter((id) => !got.includes(id)), rr: ranks.length ? 1 / ranks[0] : 0, precision: mean(ranks.map((rank, n) => (n + 1) / rank)) }];
  });
  const catches = rows.flatMap((r) => r.need.filter((id) => TAKES.has(kind.get(id)!)).map((id) => (r.missing.includes(id) ? 0 : 1)));
  return {
    mode,
    recall: mean(rows.map((r) => 1 - r.missing.length / r.need.length)),
    complete: mean(rows.map((r) => (r.missing.length ? 0 : 1))),
    catches: mean(catches),
    mrr: mean(rows.map((r) => r.rr)),
    precision: mean(rows.map((r) => r.precision)),
    rows,
    missed: rows.filter((r) => r.missing.length).map(({ q, missing }) => ({ q, missing })),
  };
}

/** How often the "weak match" caution appears on questions the policy does not address, and on ones it does. */
export function caution(ix: Index, golden: Golden[], vectors: Float32Array[]) {
  const share = (onTopic: boolean) => {
    const rows = golden.flatMap((g, i) => (g.need.length > 0 === onTopic ? [search(ix, g.q, vectors[i]).weak] : []));
    return `${rows.filter(Boolean).length}/${rows.length}`;
  };
  return { offTopicFlagged: share(false), onTopicFlagged: share(true) };
}
