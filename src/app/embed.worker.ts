import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { createEmbedder, type Embed } from '../rag/embed';

export type Request = { id: number; texts: string[] };
export type Reply =
  | { type: 'load'; bytes: number }
  | { type: 'progress'; id: number; done: number }
  | { type: 'done'; id: number; vectors: Float32Array[] }
  | { type: 'error'; id: number; message: string };

const send = (reply: Reply) => postMessage(reply);
let embedder: Promise<Embed> | undefined;

async function load(): Promise<Embed> {
  let bytes = 0;
  const get = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`Could not load the reading model (${res.status}).`);
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    const reader = res.body.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      chunks.push(r.value);
      send({ type: 'load', bytes: (bytes += r.value.length) });
    }
    return new Blob(chunks);
  };
  const base = new URL(/* @vite-ignore */ `${import.meta.env.DEV ? '/' : '../'}models/minilm/`, import.meta.url);
  const [model, vocab, wasm] = await Promise.all([
    get(new URL('model.int8.onnx', base).href).then((b) => b.arrayBuffer()),
    get(new URL('vocab.txt', base).href).then((b) => b.text()),
    get(new URL(wasmUrl, import.meta.url).href).then((b) => b.arrayBuffer()),
  ]);
  return createEmbedder({ model, vocab, wasm });
}

let queue: Promise<unknown> = Promise.resolve();

onmessage = ({ data: { id, texts } }: MessageEvent<Request>) => {
  queue = queue.then(async () => {
    try {
      const embed = await (embedder ??= load());
      const vectors = await embed(texts, (done) => send({ type: 'progress', id, done }));
      send({ type: 'done', id, vectors });
    } catch (e) {
      embedder = undefined; // let the next request try the download again
      send({ type: 'error', id, message: e instanceof Error ? e.message : String(e) });
    }
  });
};
