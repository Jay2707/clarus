import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hostedWriter, savedKey, saveKey, write, type Writer } from './app/claude';
import { embed, MODEL_BYTES, type Progress } from './app/embedder';
import { deletePolicy, listPolicies, savePolicy, type Saved } from './app/library';
import { openPdf } from './app/pdf';
import { GENERAL, SAMPLES, type Sample } from './app/samples';
import type { Task } from './rag/answer';
import { normalise } from './rag/embed';
import { readPdf } from './rag/parse';
import { buildIndex, passage, search, tokens, type Index } from './rag/retrieve';
import { Ask, type Result } from './ui/Ask';
import { Catches } from './ui/Catches';
import { ConnectDialog } from './ui/ConnectDialog';
import { Landing } from './ui/Landing';
import { Proof } from './ui/Proof';
import { ThemePicker } from './ui/ThemePicker';
import { Strip, Viewer } from './ui/Viewer';

type Doc = Omit<Saved, 'version'>;
type Tab = 'ask' | 'catches' | 'proof';
const TABS: [Tab, string][] = [['ask', 'Ask'], ['catches', 'Catches'], ['proof', 'Proof']];

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

/** A letter is mostly courtesy. Averaging the sentences that carry content keeps the reason in view. */
async function embedInput(task: Task, input: string): Promise<Float32Array> {
  const sentences = task === 'question' ? [input] : input.split(/(?<=[.!?])\s+|\n+/).filter((s) => tokens(s).length >= 4).slice(0, 24);
  const vectors = await embed(sentences.length ? sentences : [input]);
  return normalise(vectors[0].map((_, d) => vectors.reduce((sum, v) => sum + v[d], 0)));
}

export function App() {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [doc, setDoc] = useState<Doc>();
  const [index, setIndex] = useState<Index>();
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [tab, setTab] = useState<Tab>('ask');
  const [results, setResults] = useState<Result[]>([]);
  const [currentId, setCurrentId] = useState<number>();
  const [selected, setSelected] = useState<string>();
  const [paneOpen, setPaneOpen] = useState(false);
  const [writer, setWriter] = useState<Writer | undefined>(savedKey);
  const [connecting, setConnecting] = useState(false);
  const openId = useRef<string>(undefined);
  const indexing = useRef<Promise<Index>>(undefined);
  const abort = useRef<AbortController>(undefined);
  const nextId = useRef(1);

  const refresh = useCallback(() => listPolicies().then(setSaved, () => setSaved([])), []);
  useEffect(() => void refresh(), [refresh]);
  useEffect(() => void hostedWriter().then((w) => w && setWriter(w)), []);

  const store = (d: Doc) => savePolicy(d).then(refresh, () => undefined); // private windows may refuse storage

  const readIn = (d: Doc) => {
    const job = (async () => {
      const vectors = d.vectors ?? (await embed(d.policy.clauses.map(passage), (p) => openId.current === d.id && setProgress(p)));
      return { ix: buildIndex(d.policy, vectors), vectors };
    })();
    indexing.current = job.then((r) => r.ix);
    job.then(
      ({ ix, vectors }) => {
        if (openId.current !== d.id) return;
        setIndex(ix);
        setProgress(undefined);
        if (!d.vectors) {
          setDoc((now) => {
            const next = { ...(now ?? d), vectors };
            void store(next);
            return next;
          });
        }
      },
      (e) => {
        if (openId.current !== d.id) return;
        setProgress(undefined);
        setError(message(e));
      },
    );
  };

  const show = (d: Doc) => {
    openId.current = d.id;
    setDoc(d);
    setIndex(undefined);
    setResults([]);
    setCurrentId(undefined);
    setSelected(undefined);
    setError(undefined);
    setTab('ask');
    readIn(d);
  };

  const load = async (id: string, name: string, get: () => Promise<ArrayBuffer>) => {
    setBusy(true);
    setError(undefined);
    try {
      const bytes = await get();
      const pdf = await openPdf(bytes);
      const policy = await readPdf(pdf, name).finally(() => pdf.loadingTask.destroy());
      show({ id, name: policy.title, addedAt: Date.now(), bytes, policy });
    } catch (e) {
      const kind = (e as Error).name;
      setError(kind === 'PasswordException' ? 'This PDF is locked with a password. Save an unlocked copy and try that.' : kind === 'InvalidPDFException' ? 'That file is not a PDF Proviso can open.' : message(e));
    } finally {
      setBusy(false);
    }
  };

  const openSample = (s: Sample) => {
    const known = saved.find((p) => p.id === s.id);
    if (known) return show(known);
    void load(s.id, s.name, async () => {
      const res = await fetch(new URL(`samples/${s.id}.pdf`, document.baseURI));
      if (!res.ok) throw new Error('Could not load the sample policy.');
      return res.arrayBuffer();
    });
  };

  const close = () => {
    abort.current?.abort();
    openId.current = undefined;
    setDoc(undefined);
    setError(undefined);
    void refresh();
  };

  const patch = (id: number, change: Partial<Result>) => setResults((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)));

  const ask = async (task: Task, input: string) => {
    if (!doc) return;
    abort.current?.abort();
    const id = nextId.current++;
    const policyId = doc.id;
    setBusy(true);
    setError(undefined);
    try {
      if (!index && !progress) readIn(doc); // the first attempt failed, so try again
      const ix = index ?? (await indexing.current!);
      const found = search(ix, input, await embedInput(task, input));
      if (openId.current !== policyId) return;
      setResults((all) => [{ id, task, input, search: found, writing: !!writer }, ...all]);
      setCurrentId(id);
      setSelected(found.hits[0]?.clause.id);
      setBusy(false);
      if (!writer) return;
      const controller = (abort.current = new AbortController());
      try {
        patch(id, { answer: await write(writer, task, input, found.hits, controller.signal), writing: false });
      } catch (e) {
        patch(id, { writing: false, error: controller.signal.aborted ? undefined : message(e) });
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const current = results.find((r) => r.id === currentId);
  const cited = useMemo(() => new Set(tab === 'ask' ? current?.search.hits.filter((h) => h.likely).map((h) => h.clause.id) : []), [tab, current]);
  const select = (id: string) => {
    setSelected(id);
    setPaneOpen(true);
  };
  const sample = SAMPLES.find((s) => s.id === doc?.id);

  return (
    <div className={doc ? 'app working' : 'app'}>
      <header>
        <button type="button" className="wordmark" onClick={close} aria-label="Proviso, home">Proviso</button>
        {doc && <span className="doc-name">{doc.name}</span>}
        <span className="spacer" />
        {writer?.via !== 'claude.ai' && (
          <button type="button" className="plain" onClick={() => setConnecting(true)}>{writer ? 'Claude connected' : 'Connect Claude'}</button>
        )}
        <ThemePicker />
      </header>

      {!doc ? (
        <Landing
          saved={saved.filter((p) => !SAMPLES.some((s) => s.id === p.id))}
          busy={busy}
          error={error}
          connected={!!writer}
          onSample={openSample}
          onFile={(f) => void load(crypto.randomUUID(), f.name.replace(/\.pdf$/i, ''), () => f.arrayBuffer())}
          onOpen={show}
          onDelete={(id) => void deletePolicy(id).then(refresh)}
        />
      ) : (
        <main className="desk">
          <div className="work">
            <nav role="tablist" aria-label="Views">
              {TABS.map(([id, label], i) => (
                <button
                  key={id}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  aria-controls="panel"
                  tabIndex={tab === id ? 0 : -1}
                  onClick={() => setTab(id)}
                  onKeyDown={(e) => {
                    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                    if (!step) return;
                    const [next] = TABS[(i + step + TABS.length) % TABS.length];
                    setTab(next);
                    document.getElementById(`tab-${next}`)?.focus();
                  }}
                >{label}</button>
              ))}
            </nav>
            {progress && <Reading progress={progress} total={doc.policy.clauses.length} />}
            <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="panel">
              {tab === 'ask' && (
                <Ask
                  policy={doc.policy}
                  suggestions={sample?.suggestions ?? GENERAL}
                  sampleLetter={sample?.letter}
                  results={results}
                  current={current}
                  busy={busy}
                  error={error}
                  connected={!!writer}
                  selected={selected}
                  onAsk={(t, i) => void ask(t, i)}
                  onStop={() => abort.current?.abort()}
                  onOpen={setCurrentId}
                  onConnect={() => setConnecting(true)}
                  onSelect={select}
                />
              )}
              {tab === 'catches' && (
                <Catches
                  policy={doc.policy}
                  startsOn={doc.startsOn ?? ''}
                  selected={selected}
                  onStart={(startsOn) => {
                    const next = { ...doc, startsOn };
                    setDoc(next);
                    void store(next);
                  }}
                  onSelect={select}
                />
              )}
              {tab === 'proof' && <Proof index={index} sample={sample?.id} />}
            </div>
          </div>
          <aside className={paneOpen ? 'source open' : 'source'} aria-label="The policy">
            <button type="button" className="close-pane" onClick={() => setPaneOpen(false)}>Back to the answer</button>
            <Strip policy={doc.policy} cited={cited} selected={selected} onSelect={select} />
            <Viewer bytes={doc.bytes} policy={doc.policy} cited={cited} selected={selected} onSelect={select} />
          </aside>
        </main>
      )}
      {connecting && <ConnectDialog connected={!!writer} onSave={(key) => setWriter(saveKey(key))} onClose={() => setConnecting(false)} />}
    </div>
  );
}

function Reading({ progress, total }: { progress: Progress; total: number }) {
  const loading = progress.step === 'load';
  const share = loading ? progress.bytes / MODEL_BYTES : progress.done / total;
  return (
    <div className="reading" role="status">
      <span>{loading ? `Loading the reading model, ${Math.round(progress.bytes / 1e6)} of ${MODEL_BYTES / 1e6} MB` : `Reading clause ${progress.done} of ${total}`}</span>
      <progress max={1} value={Math.min(share, 1)} />
    </div>
  );
}
