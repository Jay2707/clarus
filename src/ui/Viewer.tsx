import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { openPdf } from '../app/pdf';
import type { Policy } from '../rag/types';
import { heading, side } from './bits';

interface Props {
  bytes: ArrayBuffer;
  policy: Policy;
  /** Clauses the current answer rests on. */
  cited: ReadonlySet<string>;
  selected?: string;
  onSelect: (id: string) => void;
}

/** The whole policy as one strip, a bar per clause in reading order. Bars drop for what the policy takes back. */
export function Strip({ policy, cited, selected, onSelect }: Omit<Props, 'bytes'>) {
  const gives = policy.clauses.filter((c) => side(c.kind) === 'give').length;
  const takes = policy.clauses.filter((c) => side(c.kind) === 'take').length;
  return (
    <figure className="strip">
      <div className={cited.size ? 'bars dimmed' : 'bars'}>
        {policy.clauses.map((c) => (
          <button
            key={c.id}
            type="button"
            tabIndex={-1}
            className={`${side(c.kind)}${cited.has(c.id) ? ' cited' : ''}${c.id === selected ? ' on' : ''}`}
            title={`${c.id} ${heading(c)}`}
            aria-label={`Clause ${c.id}, ${heading(c)}`}
            onClick={() => onSelect(c.id)}
          />
        ))}
      </div>
      <figcaption>
        <span className="give">{gives} clauses give</span>
        <span>{policy.clauses.length} in all</span>
        <span className="take">{takes} take back</span>
      </figcaption>
    </figure>
  );
}

export function Viewer({ bytes, policy, cited, selected, onSelect }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [sizes, setSizes] = useState<{ width: number; height: number }[]>([]);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let doc: PDFDocumentProxy | undefined;
    setPdf(undefined);
    void openPdf(bytes).then(async (opened) => {
      doc = opened;
      const all = [];
      for (let n = 1; n <= opened.numPages; n++) {
        const { width, height } = (await opened.getPage(n)).getViewport({ scale: 1 });
        all.push({ width, height });
      }
      if (!live) return void opened.loadingTask.destroy();
      setSizes(all);
      setPdf(opened);
    });
    return () => {
      live = false;
      void doc?.loadingTask.destroy();
    };
  }, [bytes]);

  useEffect(() => {
    if (!selected || !pdf) return;
    const box = scroller.current?.querySelector<HTMLElement>('.hl.on');
    const pane = scroller.current;
    if (!box || !pane) return;
    const top = box.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - pane.clientHeight / 3;
    pane.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [selected, pdf]);

  return (
    <div className="pages" ref={scroller} tabIndex={0} role="region" aria-label="Policy document">
      {!pdf && <p className="quiet">Opening the document…</p>}
      {pdf && sizes.map((size, i) => (
        <div className="page" key={i} style={{ aspectRatio: `${size.width} / ${size.height}` }}>
          <PageCanvas pdf={pdf} number={i + 1} />
          {policy.clauses
            .filter((c) => c.id === selected || cited.has(c.id))
            .flatMap((c) => c.boxes.filter((b) => b.page === i + 1).map((b, j) => (
              <button
                key={`${c.id}-${j}`}
                type="button"
                tabIndex={-1}
                className={`hl ${side(c.kind)}${c.id === selected ? ' on' : ''}`}
                aria-label={`Clause ${c.id}`}
                onClick={() => onSelect(c.id)}
                style={{
                  left: `${((b.x - 5) / size.width) * 100}%`,
                  top: `${((b.y - 2) / size.height) * 100}%`,
                  width: `${((b.w + 10) / size.width) * 100}%`,
                  height: `${((b.h + 6) / size.height) * 100}%`,
                }}
              />
            )))}
        </div>
      ))}
    </div>
  );
}

/** Draws a page only once it is near the screen, so a 60-page policy opens as fast as a 3-page one. */
function PageCanvas({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    let task: { cancel(): void } | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        void pdf.getPage(number).then((page) => {
          const scale = (Math.max(el.clientWidth, 320) * Math.min(devicePixelRatio * 1.25, 3)) / page.getViewport({ scale: 1 }).width;
          const viewport = page.getViewport({ scale });
          el.width = viewport.width;
          el.height = viewport.height;
          const render = page.render({ canvas: el, viewport });
          task = render;
          return render.promise;
        }).catch(() => undefined); // cancelled when another policy is opened
      },
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      task?.cancel();
    };
  }, [pdf, number]);
  return <canvas ref={canvas} role="img" aria-label={`Page ${number}`} />;
}
