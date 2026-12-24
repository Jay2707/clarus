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
  missed: { q: string; missing: string[] }[];
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

export function score(ix: Index, golden: Golden[], vectors: Float32Array[], mode: Mode, k = 8): Score {
  const kind = new Map(ix.policy.clauses.map((c) => [c.id, c.kind]));
  const rows = golden.flatMap(({ q, need }, i) => {
    if (!need.length) return [];
    const got = search(ix, q, vectors[i], mode, k).hits.map((h) => h.clause.id);
    const first = got.findIndex((id) => need.includes(id));
    return [{ q, need, missing: need.filter((id) => !got.includes(id)), rr: first < 0 ? 0 : 1 / (first + 1) }];
  });
  const catches = rows.flatMap((r) => r.need.filter((id) => TAKES.has(kind.get(id)!)).map((id) => (r.missing.includes(id) ? 0 : 1)));
  return {
    mode,
    recall: mean(rows.map((r) => 1 - r.missing.length / r.need.length)),
    complete: mean(rows.map((r) => (r.missing.length ? 0 : 1))),
    catches: mean(catches),
    mrr: mean(rows.map((r) => r.rr)),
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
