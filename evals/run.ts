// npm run eval            prints the ablation and writes evals/results.json
// npm run eval -- health  prints one policy, with every miss
import { writeFileSync } from 'node:fs';
import golden from './golden.json';
import { loadEmbedder, loadPolicy } from './load';
import { buildIndex, passage, type Mode } from '../src/rag/retrieve';
import { caution, score } from '../src/rag/score';

const MODES: Mode[] = ['bm25', 'dense', 'hybrid', 'linked'];
const only = process.argv[2];
const embed = await loadEmbedder();
const results: Record<string, unknown> = {};

for (const [name, questions] of Object.entries(golden)) {
  if (only && only !== name) continue;
  const policy = await loadPolicy(name);
  const ids = new Set(policy.clauses.map((c) => c.id));
  for (const g of questions) for (const id of g.need) if (!ids.has(id)) throw new Error(`${name}: no clause ${id}`);

  const started = performance.now();
  const index = buildIndex(policy, await embed(policy.clauses.map(passage)));
  const perClause = (performance.now() - started) / policy.clauses.length;
  const vectors = await embed(questions.map((g) => g.q));

  const scores = MODES.map((mode) => score(index, questions, vectors, mode));
  console.log(`\n${name}: ${policy.clauses.length} clauses, ${questions.length} questions, ${perClause.toFixed(0)} ms per clause`);
  console.table(Object.fromEntries(scores.map(({ mode, missed, ...s }) => [mode, Object.fromEntries(Object.entries(s).map(([k, v]) => [k, +(v as number).toFixed(3)]))])));
  const cautions = caution(index, questions, vectors);
  console.log(cautions);
  if (only) {
    for (const m of scores.at(-1)!.missed) console.log('missed', m.missing.join(' '), '|', m.q);
    console.log(questions.map((g, i) => [Math.max(...index.vectors.map((v) => v.reduce((s, x, d) => s + x * vectors[i][d], 0))).toFixed(2), g.need.length ? '' : 'OFF', g.q].join(' ')).sort().slice(0, 12).join('\n'));
  }
  results[name] = { clauses: policy.clauses.length, questions: questions.length, scores: scores.map(({ missed, ...s }) => s), ...cautions };
}
if (!only) writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
