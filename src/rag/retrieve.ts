import { DEFINES } from './classify';
import { dot } from './embed';
import type { Clause, Hit, Policy, Via } from './types';

export type Mode = 'bm25' | 'dense' | 'hybrid' | 'linked' | 'reranked';

export interface Index {
  policy: Policy;
  vectors: Float32Array[];
  /** Term frequencies per clause. */
  terms: Map<string, number>[];
  lengths: number[];
  avgLength: number;
  df: Map<string, number>;
  /** Defined term, lower case, to the clause that defines it. A term used all over ("hospital") is common. */
  defined: Map<string, { at: number; common: boolean }>;
}

const STOP = new Set(
  'a an and any are as at be been but by can could did do does for from get had has have how i if in is it its me my of on or our shall should so than that the their them then there these they this to under up was we were what when where which while who will with would you your am not no '.concat(
    // Words nearly every policyholder question contains and nearly every clause does too.
    'policy policies insurance insured insurer cover covered covers coverage claim claims claimed pay paid pays payable payment happens get got want',
  ).split(' '),
);

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((t) => !STOP.has(t))
    .map((t) => (t.length > 4 ? t.replace(/(?:ies)$/, 'y').replace(/(?:ations?|ing|ed|ment|es|s|e)$/, '') : t.replace(/s$/, '')));
}

/** What the embedder reads. The heading and lead-in give a short clause the context it lost when it was cut out. */
export const passage = (c: Clause) =>
  [c.section.replace(/^[\d.]+ /, ''), c.title, `${c.lead} ${c.text}`.trim()].filter(Boolean).join('. ');

export function buildIndex(policy: Policy, vectors: Float32Array[]): Index {
  const terms = policy.clauses.map((c) => {
    const tf = new Map<string, number>();
    for (const t of tokens(passage(c))) tf.set(t, (tf.get(t) ?? 0) + 1);
    return tf;
  });
  const df = new Map<string, number>();
  for (const tf of terms) for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const lengths = terms.map((tf) => [...tf.values()].reduce((a, b) => a + b, 0));
  const defined: Index['defined'] = new Map();
  policy.clauses.forEach((c, i) => {
    const m = c.kind === 'definition' && c.text.match(DEFINES);
    if (!m) return;
    const term = m[1].toLowerCase();
    const users = policy.clauses.filter((o) => o.text.toLowerCase().includes(term)).length;
    defined.set(term, { at: i, common: users > policy.clauses.length * 0.08 });
  });
  return { policy, vectors, terms, lengths, df, defined, avgLength: lengths.reduce((a, b) => a + b, 0) / lengths.length };
}

function bm25(ix: Index, query: string): number[] {
  const n = ix.terms.length;
  const q = new Set(tokens(query));
  return ix.terms.map((tf, i) => {
    let score = 0;
    for (const t of q) {
      const f = tf.get(t);
      if (!f) continue;
      const df = ix.df.get(t)!;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      score += (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * ix.lengths[i]) / ix.avgLength));
    }
    return score;
  });
}

/** Meaning leads and exact words nudge. Equal-weight rank fusion scored worse than dense alone (see evals). */
const blend = (cosine: number[], lexical: number[], weight: number) => {
  const top = Math.max(...lexical) || 1;
  return cosine.map((c, i) => c + (weight * lexical[i]) / top);
};

/** Tuned on the health policy only. The travel policy is the held-out test. */
export const TUNING = { lexical: 0.1, matches: 3, links: 3, rerank: 0.15, shortlist: 16 };

/** Share of the top score a plain match needs to count as likely. On the health policy this keeps 41 of 43 needed clauses. */
const LIKELY = 0.7;

/** Below this, warn that the match is weak. Too blunt to refuse on: it misjudges about 1 real question in 28. */
export const FLOOR = 0.3;

export interface Search {
  hits: Hit[];
  /** True when even the closest clause is a poor match, so the policy may not address the question. */
  weak: boolean;
}

function closest(ix: Index, query: string, qvec: Float32Array, mode: Mode) {
  const lexical = bm25(ix, query);
  const cosine = ix.vectors.map((v) => dot(v, qvec));
  const fused = mode === 'bm25' ? lexical : mode === 'dense' ? cosine : blend(cosine, lexical, TUNING.lexical);
  return { lexical, cosine, fused, order: fused.map((_, i) => i).sort((a, b) => fused[b] - fused[a]) };
}

/** The clauses worth a second, slower reading, closest first. */
export const shortlist = (ix: Index, query: string, qvec: Float32Array) =>
  closest(ix, query, qvec, 'reranked').order.slice(0, TUNING.shortlist).map((i) => passage(ix.policy.clauses[i]));

/**
 * Plain retrieval finds the clause that looks most like the question. In a policy that is usually the
 * promise, while the clause that limits it sits in another section under other words. What ties them
 * together is the drafting itself, so `linked` mode reads the policy the way a lawyer would:
 *   named   clauses the question mentions by number
 *   match   the closest clauses by meaning, nudged by exact words
 *   links   clauses the top matches cite, clauses that cite them, and the defined terms they turn on
 * Whatever room is left goes to the next closest matches.
 * `reranked` does the same after a second model has reread the `shortlist`. It needs that model's `scores`.
 */
export function search(ix: Index, query: string, qvec: Float32Array, mode: Mode = 'linked', scores: number[] = [], k = 8): Search {
  const { clauses } = ix.policy;
  const { lexical, cosine, fused, order } = closest(ix, query, qvec, mode);
  if (mode === 'reranked') {
    const [low, high] = [Math.min(...scores), Math.max(...scores)];
    const lifted = new Map(order.map((i, at) => [i, fused[i] + (at < scores.length ? (TUNING.rerank * (scores[at] - low)) / (high - low || 1) : 0)]));
    order.sort((a, b) => lifted.get(b)! - lifted.get(a)!);
  }

  const picked = new Map<number, Via>();
  const add = (i: number, via: Via) => {
    if (i >= 0 && picked.size < k && !picked.has(i)) picked.set(i, via);
  };

  if (mode === 'linked' || mode === 'reranked') {
    const at = (id: string) => clauses.findIndex((c) => c.id === id);
    for (const id of query.match(/\b\d+\.\d+(?:\.\d+)*(?:\([a-z]\))?/g) ?? []) add(at(id), { how: 'named' });
    order.slice(0, TUNING.matches).forEach((i) => add(i, { how: 'match' }));
    linksFrom(ix, [...picked.keys()])
      .filter(([j]) => !picked.has(j))
      // Cross-references first, then the defined terms closest to the question. Real policies define dozens.
      .sort(([a, x], [b, y]) => (x.how === 'defines' && y.how === 'defines' ? cosine[b] - cosine[a] : +(x.how === 'defines') - +(y.how === 'defines')))
      .slice(0, TUNING.links)
      .forEach(([j, via]) => add(j, via));
  }
  order.forEach((i) => add(i, { how: 'match' }));

  const hits = [...picked].map(([i, via]) => ({
    clause: clauses[i],
    via,
    bm25: lexical[i],
    cosine: cosine[i],
    fused: fused[i],
    likely: via.how !== 'match' || fused[i] >= LIKELY * Math.max(...fused),
  }));
  return { hits, weak: Math.max(...cosine) < FLOOR && !hits.some((h) => h.via.how === 'named') };
}

function linksFrom(ix: Index, sources: number[]): [number, Via][] {
  const { clauses } = ix.policy;
  const links: [number, Via][] = [];
  for (const i of sources) {
    const from = clauses[i].id;
    clauses.forEach((c, j) => clauses[i].refs.includes(c.id) && links.push([j, { how: 'cites', from }]));
    clauses.forEach((c, j) => c.refs.includes(from) && links.push([j, { how: 'cited-by', from }]));
    for (const [term, { at, common }] of ix.defined) {
      if (!common && at !== i && clauses[i].text.toLowerCase().includes(term)) links.push([at, { how: 'defines', from }]);
    }
  }
  return links;
}
