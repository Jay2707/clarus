import type { Reply, Request } from './embed.worker';

/** Download size of the model and its runtime, for the progress bar. */
export const MODEL_BYTES = 38_000_000;

export type Progress = { step: 'load'; bytes: number } | { step: 'read'; done: number };

interface Job {
  resolve: (vectors: Float32Array[]) => void;
  reject: (e: Error) => void;
  onProgress?: (p: Progress) => void;
}

const jobs = new Map<number, Job>();
let worker: Worker | undefined;
let nextId = 0;

function start(): Worker {
  const w = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.type === 'load') return jobs.forEach((j) => j.onProgress?.({ step: 'load', bytes: data.bytes }));
    const job = jobs.get(data.id);
    if (data.type === 'progress') return job?.onProgress?.({ step: 'read', done: data.done });
    jobs.delete(data.id);
    if (data.type === 'done') job?.resolve(data.vectors);
    else job?.reject(new Error(data.message));
  };
  w.onerror = () => {
    jobs.forEach((j) => j.reject(new Error('The reading model could not start in this browser.')));
    jobs.clear();
    worker = undefined;
  };
  return w;
}

export function embed(texts: string[], onProgress?: (p: Progress) => void): Promise<Float32Array[]> {
  worker ??= start();
  const request: Request = { id: nextId++, texts };
  return new Promise((resolve, reject) => {
    jobs.set(request.id, { resolve, reject, onProgress });
    worker!.postMessage(request);
  });
}
