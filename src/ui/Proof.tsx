import { useState } from 'react';
import results from '../../evals/results.json';
import golden from '../../evals/golden.json';
import { embed } from '../app/embedder';
import type { Index, Mode } from '../rag/retrieve';
import { score, type Score } from '../rag/score';

const NAMES: Record<Mode, string> = {
  bm25: 'Exact words (BM25)',
  dense: 'Meaning (embeddings)',
  hybrid: 'Both together',
  linked: 'Both, plus linked clauses',
};
const MODES: Mode[] = ['bm25', 'dense', 'hybrid', 'linked'];
const pct = (x: number) => `${Math.round(x * 100)}%`;

function Table({ scores }: { scores: Omit<Score, 'missed'>[] }) {
  return (
    <ul className="bars-chart">
      {scores.map((s) => (
        <li key={s.mode} className={s.mode === 'linked' ? 'best' : ''}>
          <span className="name">{NAMES[s.mode]}</span>
          <span className="bar"><span style={{ width: pct(s.complete) }} /></span>
          <b>{pct(s.complete)}</b>
          <span className="quiet">{pct(s.recall)} of clauses, {pct(s.catches)} of catches</span>
        </li>
      ))}
    </ul>
  );
}

export function Proof({ index, sample }: { index?: Index; sample?: keyof typeof golden }) {
  const [live, setLive] = useState<{ scores: Score[]; ms: number }>();
  const [running, setRunning] = useState(false);
  const { travel, health } = results;

  const run = async () => {
    if (!index || !sample) return;
    setRunning(true);
    const started = performance.now();
    const questions = golden[sample];
    const vectors = await embed(questions.map((g) => g.q));
    setLive({ scores: MODES.map((mode) => score(index, questions, vectors, mode)), ms: performance.now() - started });
    setRunning(false);
  };

  return (
    <>
      <section>
        <h2>Does it find every clause that matters?</h2>
        <p>An answer that misses one limit is a wrong answer. So the test is strict: for each question, were <em>all</em> the clauses a correct answer needs among the eight retrieved?</p>
        <h3>Travel policy, never used for tuning</h3>
        <Table scores={travel.scores as Score[]} />
        <h3>Health policy, used for tuning</h3>
        <Table scores={health.scores as Score[]} />
      </section>
      <section>
        <h2>What this does not show</h2>
        <ul className="prose">
          <li>Both policies and all {health.questions + travel.questions} questions were written for this project. Real policies are longer and messier, so expect lower numbers on them.</li>
          <li>On the travel policy, linked retrieval found a smaller share of the individual catches than embeddings alone ({pct(travel.scores[3].catches)} against {pct(travel.scores[1].catches)}), though it completed more questions.</li>
          <li>The “no close match” warning is a rough guide. It appeared on {health.offTopicFlagged} and {travel.offTopicFlagged} off-topic questions, and wrongly on {health.onTopicFlagged} and {travel.onTopicFlagged} real ones.</li>
          <li>These numbers test retrieval. Claude’s written answers are checked line by line against the policy, but have not been scored as a set.</li>
        </ul>
      </section>
      {sample && (
        <section>
          <h2>Run it yourself</h2>
          <p>The same {golden[sample].length} questions, on this device, against the policy you have open.</p>
          <button type="button" className="primary" onClick={run} disabled={!index || running}>{running ? 'Running…' : index ? 'Run the test' : 'Waiting for the policy to be read'}</button>
          {live && (
            <div role="status">
              <Table scores={live.scores} />
              <p className="quiet">Took {(live.ms / 1000).toFixed(1)} seconds.</p>
              <h3>What linked retrieval missed</h3>
              <ul className="prose">{live.scores[3].missed.map((x) => <li key={x.q}>{x.q} <span className="no">{x.missing.join(', ')}</span></li>)}</ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}
