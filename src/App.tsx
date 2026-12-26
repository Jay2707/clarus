import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { hostedWriter, write, type Writer } from './app/claude';
import { embed, MODEL_BYTES, rerank, type Progress } from './app/embedder';
import { openPdf } from './app/pdf';
import { GENERAL, SAMPLES, type Sample } from './app/samples';
import type { Task } from './rag/answer';
import { normalise } from './rag/embed';
import { readPdf } from './rag/parse';
import { buildIndex, passage, search, shortlist, tokens, type Index } from './rag/retrieve';
import { Ask, type Result } from './ui/Ask';
import { Catches } from './ui/Catches';
import { Compare, type Comparison } from './ui/Compare';
import { ConnectDialog } from './ui/ConnectDialog';
import { Landing, LINKS } from './ui/Landing';
import { Proof } from './ui/Proof';
import { ThemePicker } from './ui/ThemePicker';
import { Strip, Viewer } from './ui/Viewer';
import type { Policy } from './rag/types';

/** Lives in memory only. Nothing a person opens, types or connects is written to disk. */
interface Doc {
  id: string;
  bytes: ArrayBuffer;
  policy: Policy;
  /** Policy start date as typed, YYYY-MM-DD. */
  startsOn?: string;
}
type Tab = 'ask' | 'catches' | 'compare' | 'proof';
const TABS: [Tab, string][] = [['ask', 'Ask'], ['catches', 'Catches'], ['compare', 'Compare'], ['proof', 'Proof']];

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

async function open(source: Sample | File): Promise<Doc> {
  const upload = source instanceof File;
  let bytes: ArrayBuffer;
  if (upload) bytes = await source.arrayBuffer();
  else {
    const res = await fetch(new URL(`samples/${source.id}.pdf`, document.baseURI));
    if (!res.ok) throw new Error('Could not load the sample policy.');
    bytes = await res.arrayBuffer();
  }
  try {
    const pdf = await openPdf(bytes);
    const policy = await readPdf(pdf, source.name.replace(/\.pdf$/i, '')).finally(() => pdf.loadingTask.destroy());
    return { id: upload ? crypto.randomUUID() : source.id, bytes, policy };
  } catch (e) {
    const kind = (e as Error).name;
    if (kind === 'PasswordException') throw new Error('This PDF is locked with a password. Save an unlocked copy and try that.');
    if (kind === 'InvalidPDFException') throw new Error('That file is not a PDF Clarus can open.');
    throw e;
  }
}

/** Slides the policy up over the home page, or away again. Browsers without view transitions just switch. */
function turn(to: 'policy' | 'home', update: () => void) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  document.documentElement.dataset.turn = to;
  // The browser skips the animation, but still updates, when the tab is hidden.
  document.startViewTransition(() => flushSync(update)).ready.catch(() => {});
}

const indexOf = async (policy: Policy, onProgress?: (p: Progress) => void) => buildIndex(policy, await embed(policy.clauses.map(passage), onProgress));

/** A letter is mostly courtesy. Averaging the sentences that carry content keeps the reason in view. */
async function embedInput(task: Task, input: string): Promise<Float32Array> {
  const sentences = task === 'question' ? [input] : input.split(/(?<=[.!?])\s+|\n+/).filter((s) => tokens(s).length >= 4).slice(0, 24);
  const vectors = await embed(sentences.length ? sentences : [input]);
  return normalise(vectors[0].map((_, d) => vectors.reduce((sum, v) => sum + v[d], 0)));
}

export function App() {
  const [doc, setDoc] = useState<Doc>();
  const [index, setIndex] = useState<Index>();
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [tab, setTab] = useState<Tab>('ask');
  const [slide, setSlide] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [currentId, setCurrentId] = useState<number>();
  const [selected, setSelected] = useState<string>();
  const [paneOpen, setPaneOpen] = useState(false);
  const [comparison, setComparison] = useState<Comparison>();
  const [writer, setWriter] = useState<Writer>();
  const [connecting, setConnecting] = useState(false);
  const openId = useRef<string>(undefined);
  const indexing = useRef<Promise<Index>>(undefined);
  const abort = useRef<AbortController>(undefined);
  const nextId = useRef(1);
  /** What to ask as soon as the policy is open. */
  const first = useRef<[Task, string]>(undefined);

  useEffect(() => void hostedWriter().then((w) => w && setWriter(w)), []);

  const readIn = (d: Doc) => {
    const current = () => openId.current === d.id;
    const job = (indexing.current = indexOf(d.policy, (p) => current() && setProgress(p)));
    job.then(
      (ix) => {
        if (!current()) return;
        setIndex(ix);
        setProgress(undefined);
      },
      (e) => {
        if (!current()) return;
        indexing.current = undefined;
        setProgress(undefined);
        setError(message(e));
      },
    );
  };

  const show = (d: Doc) => {
    openId.current = d.id;
    scrollTo({ top: 0, behavior: 'instant' });
    setSlide(0);
    setDoc(d);
    setIndex(undefined);
    setProgress(undefined);
    setComparison(undefined);
    setResults([]);
    setCurrentId(undefined);
    setSelected(undefined);
    setError(undefined);
    setTab('ask');
    readIn(d);
  };

  const load = async (source: Sample | File, asking?: [Task, string]) => {
    setBusy(true);
    setError(undefined);
    try {
      const opened = await open(source);
      first.current = asking;
      turn('policy', () => show(opened));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    abort.current?.abort();
    openId.current = undefined;
    turn('home', () => {
      scrollTo({ top: 0, behavior: 'instant' });
      setDoc(undefined);
      setResults([]);
      setIndex(undefined);
      setProgress(undefined);
      setComparison(undefined);
      setError(undefined);
    });
  };

  const go = (next: Tab) => {
    const at = (id: Tab) => TABS.findIndex(([t]) => t === id);
    setSlide(Math.sign(at(next) - at(tab)));
    setTab(next);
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
      if (!indexing.current) readIn(doc); // the first attempt failed, so try again
      const ix = index ?? (await indexing.current!);
      const vector = await embedInput(task, input);
      const started = performance.now();
      // The reranker was only tested on questions, so a letter goes without.
      const scores = task === 'question' ? await rerank(input, shortlist(ix, input, vector)) : undefined;
      const found = search(ix, input, vector, scores && 'reranked', scores);
      const ms = performance.now() - started;
      if (openId.current !== policyId) return;
      setResults((all) => [{ id, task, input, search: found, ms, writing: !!writer }, ...all]);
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

  useEffect(() => {
    const asking = first.current;
    first.current = undefined;
    if (doc && asking) void ask(...asking);
  }, [doc]);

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
        <button type="button" className="wordmark" onClick={() => (doc ? close() : scrollTo({ top: 0 }))} aria-label="Clarus, home">CLARUS</button>
        {doc && <span className="doc-name">{doc.policy.title}</span>}
        <span className="spacer" />
        {!doc && (
          <>
            <nav id="menu" popover="auto" aria-label="Main" onClick={(e) => e.target instanceof HTMLAnchorElement && e.currentTarget.hidePopover()}>
              {LINKS.map(([href, name]) => <a key={href} href={href}>{name}</a>)}
            </nav>
            <button type="button" className="plain menu" popoverTarget="menu">Menu</button>
          </>
        )}
        {writer?.via !== 'claude.ai' && (
          <button type="button" className="plain" onClick={() => setConnecting(true)}>{writer ? 'Claude connected' : 'Connect Claude'}</button>
        )}
        <ThemePicker />
      </header>

      {!doc ? (
        <Landing
          busy={busy}
          error={error}
          connected={!!writer}
          onSample={(s, task, input) => void load(s, task && input ? [task, input] : undefined)}
          onFile={(f) => void load(f)}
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
                  onClick={() => go(id)}
                  onKeyDown={(e) => {
                    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                    if (!step) return;
                    const [next] = TABS[(i + step + TABS.length) % TABS.length];
                    go(next);
                    document.getElementById(`tab-${next}`)?.focus();
                  }}
                >{label}</button>
              ))}
            </nav>
            {progress && <Reading progress={progress} total={doc.policy.clauses.length} />}
            <div key={tab} id="panel" style={{ '--slide': slide } as CSSProperties} role="tabpanel" aria-labelledby={`tab-${tab}`} className="panel">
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
                  onStart={(startsOn) => setDoc({ ...doc, startsOn })}
                  onSelect={select}
                />
              )}
              {tab === 'compare' && (
                <Compare
                  index={index}
                  sample={sample}
                  value={comparison}
                  onChange={setComparison}
                  onSelect={select}
                  load={async (source) => indexOf((await open(source)).policy)}
                />
              )}
              {tab === 'proof' && <Proof index={index} sample={sample && sample.id !== 'essential' ? sample.id : undefined} />}
            </div>
          </div>
          <aside className={paneOpen ? 'source open' : 'source'} aria-label="The policy">
            <button type="button" className="close-pane" onClick={() => setPaneOpen(false)}>Back to the answer</button>
            <Strip policy={doc.policy} cited={cited} selected={selected} onSelect={select} />
            <Viewer bytes={doc.bytes} policy={doc.policy} cited={cited} selected={selected} onSelect={select} />
          </aside>
        </main>
      )}
      {connecting && <ConnectDialog connected={!!writer} onSave={(key) => setWriter(key ? { via: 'key', key } : undefined)} onClose={() => setConnecting(false)} />}
    </div>
  );
}

function Reading({ progress, total }: { progress: Progress; total: number }) {
  const loading = progress.step === 'load';
  const share = loading ? progress.bytes / MODEL_BYTES : progress.done / total;
  return (
    <div className="reading" role="status">
      <span>{loading ? `Loading the reading models, ${Math.round(progress.bytes / 1e6)} of ${MODEL_BYTES / 1e6} MB` : `Reading clause ${progress.done} of ${total}`}</span>
      <progress max={1} value={Math.min(share, 1)} />
    </div>
  );
}
