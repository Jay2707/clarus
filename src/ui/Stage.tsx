import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

const ACTS = 5;
/** The last screens of the stage: a short rest on the last act, then the page is turned. */
export const HOLD = 1.4;

/** The rolled part of a page that is being turned: its printed side, then its back. */
export const Curl = () => <i className="curl" aria-hidden="true"><i /><i /></i>;

/** A 3D context, unless the processor would have to draw it. That takes seconds a picture, and the page would freeze. */
function graphics(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  // Browsers do not always refuse by themselves, so look at the name too.
  const name = gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) ? null : gl;
}

const at = (n: number) => ({ 'data-at': n, style: { '--at': n } as CSSProperties });

interface Props {
  /** What stands over the first act. */
  children: ReactNode;
  question: string;
  busy: boolean;
  onAnswer: () => void;
}

/** The opening: the sample policy in 3D, played by scrolling. Without a graphics card or with reduced motion the acts are plain text. */
export function Stage({ children, question, busy, onAnswer }: Props) {
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = stage.current!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.classList.toggle('still', still);
    const scroll = () => (still ? 0 : Math.min(1, Math.max(0, -el.getBoundingClientRect().top / (el.offsetHeight - HOLD * innerHeight))) * (ACTS - 1));
    const lines = [...el.querySelectorAll<HTMLElement>('[data-at]')];
    const cue = () => {
      // The menu bar is see-through until the opening has gone.
      el.classList.toggle('on', el.getBoundingClientRect().bottom > 64);
      if (still) return;
      const s = scroll();
      for (const line of lines) {
        const away = s - Number(line.dataset.at);
        const shown = Math.min(1, Math.max(0, 1 - (Math.abs(away) - 0.2) / 0.16));
        line.style.setProperty('--away', away.toFixed(3));
        line.style.opacity = String(shown);
        // Not hidden, so that a screen reader and the Tab key still find it. Focus scrolls to its act.
        line.style.pointerEvents = shown ? '' : 'none';
      }
    };
    cue();
    addEventListener('scroll', cue, { passive: true });

    let gone = false;
    let stop = () => {};
    const gl = graphics(canvas.current!);
    if (gl) void import('./scene').then(({ play }) => (gone ? undefined : play(gl, scroll, still))).then(
      (end) => {
        if (gone) return end?.();
        stop = end!;
        el.classList.add('lit');
      },
      () => {}, // the words carry the story on their own
    );
    return () => {
      gone = true;
      stop();
      removeEventListener('scroll', cue);
    };
  }, []);

  return (
    <section ref={stage} className="stage on" style={{ '--acts': ACTS } as CSSProperties}>
      <i className="cast" />
      <div className="pin">
        <div className="behind" aria-hidden="true">
          <b {...at(0)}>CLARUS</b>
          <b {...at(1)}>80</b>
        </div>
        <canvas ref={canvas} aria-hidden="true" />
        <div className="act opening" {...at(0)}>{children}</div>
        <div className="act low" {...at(1)}>
          <h2>Eighty clauses</h2>
          <p>This is a whole health policy, one sheet of paper for each clause. It is the sample that comes with Clarus.</p>
        </div>
        <div className="act split" {...at(2)}>
          <h2><span>24 give</span> <span>42 take back</span></h2>
          <p>The promises come first. What cuts them down comes chapters later, in different words.</p>
        </div>
        <div className="act side" {...at(3)}>
          <p>You ask</p>
          <h2>{question}</h2>
          <p>Clarus finds the promise in 3.9, then follows its own words to the clauses that cut it down.</p>
        </div>
        <div className="act side" {...at(4)}>
          <h2>At most ₹50,000, and nothing for 24 months</h2>
          <p>₹35,000 for a normal delivery, ₹50,000 for a caesarean. The promise and what it takes back, together, each on its page.</p>
          <button type="button" className="primary" disabled={busy} onClick={onAnswer}>Open this answer</button>
        </div>
      </div>
      <Curl />
    </section>
  );
}
