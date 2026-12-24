import { useRef, useState, type DragEvent } from 'react';
import { SAMPLES, type Sample } from '../app/samples';

interface Props {
  busy: boolean;
  error?: string;
  connected: boolean;
  onSample: (sample: Sample) => void;
  onFile: (file: File) => void;
}

// Each line is a real clause of the sample health policy.
const COPIES = [
  { copy: 'canary', clause: '6.3', text: 'but not in the first 24 months' },
  { copy: 'pink', clause: '5.2', text: 'and never more than ₹40,000 an eye' },
  { copy: 'green', clause: '5.8', text: 'less 10% outside our network' },
  { copy: 'gold', clause: '5.7', text: 'less 20% if you joined after 60' },
];

export function Landing({ busy, error, connected, onSample, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) onFile(file);
  };

  return (
    <main
      className={over ? 'landing over' : 'landing'}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={drop}
    >
      <section className="pitch">
        <h1>See what your policy takes back</h1>
        <p>Ask about a treatment, a loss or a rejected claim. Clarus finds the clause that pays, then the limits, waits and exclusions that cut it down, and shows you each one on the page.</p>
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>Read my policy</button>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
          <span className="quiet">{connected ? 'The PDF is never uploaded or saved. Claude is sent only your question and the clauses found.' : 'A PDF. It is never uploaded or saved.'}</span>
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="or">
          <span>Or try a sample</span>
          {SAMPLES.map((s) => <button key={s.id} type="button" disabled={busy} onClick={() => onSample(s)}>{s.label}</button>)}
        </div>
      </section>

      <button type="button" className="form-set" disabled={busy} onClick={() => onSample(SAMPLES[0])} aria-label="Open the sample health policy these clauses come from">
        <span className="copy top">
          <span className="stub" aria-hidden="true" />
          <span className="label">What the policy says it pays for</span>
          <span className="promise">Day care treatment, including cataract surgery.</span>
          <span className="cl">3.4</span>
        </span>
        {COPIES.map((c, i) => (
          <span key={c.copy} className={`copy ${c.copy}`} style={{ '--i': i + 1 } as React.CSSProperties}>
            <span className="promise">{c.text}</span>
            <span className="cl">{c.clause}</span>
          </span>
        ))}
      </button>
    </main>
  );
}
