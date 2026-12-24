import { useRef, useState, type DragEvent } from 'react';
import type { Saved } from '../app/library';
import { SAMPLES, type Sample } from '../app/samples';

interface Props {
  saved: Saved[];
  busy: boolean;
  error?: string;
  connected: boolean;
  onSample: (sample: Sample) => void;
  onFile: (file: File) => void;
  onOpen: (saved: Saved) => void;
  onDelete: (id: string) => void;
}

// Each line is a real clause of the sample health policy.
const COPIES = [
  { copy: 'canary', clause: '6.3', text: 'but not in the first 24 months' },
  { copy: 'pink', clause: '5.2', text: 'and never more than ₹40,000 an eye' },
  { copy: 'green', clause: '5.8', text: 'less 10% outside our network' },
  { copy: 'gold', clause: '5.7', text: 'less 20% if you joined after 60' },
];

export function Landing({ saved, busy, error, connected, onSample, onFile, onOpen, onDelete }: Props) {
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
        <p>Ask about a treatment, a loss or a rejected claim. Proviso finds the clause that pays, then the limits, waits and exclusions that cut it down, and shows you each one on the page.</p>
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>Read my policy</button>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
          <span className="quiet">{connected ? 'The PDF stays on this device. Claude is sent only the clauses found.' : 'A PDF. It stays on this device.'}</span>
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="or">
          <span>Or try one of ours</span>
          {SAMPLES.map((s) => <button key={s.id} type="button" disabled={busy} onClick={() => onSample(s)}>{s.label}</button>)}
        </div>
        {saved.length > 0 && (
          <section className="saved">
            <h2>Saved on this device</h2>
            <ul>
              {saved.map((p) => (
                <li key={p.id}>
                  <button type="button" disabled={busy} onClick={() => onOpen(p)}>{p.name}</button>
                  <button type="button" className="plain" aria-label={`Delete ${p.name}`} onClick={() => onDelete(p.id)}>Delete</button>
                </li>
              ))}
            </ul>
          </section>
        )}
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
