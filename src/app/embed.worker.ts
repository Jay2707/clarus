import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { createEmbedder, createReranker, type Embed, type Rerank } from '../rag/embed';

/** With a query the texts are scored against it. Without one they are embedded. */
export type Request = { id: number; texts: string[]; query?: string };
export type Reply =
  | { type: 'load'; bytes: number }
  | { type: 'progress'; id: number; done: number }
  | { type: 'done'; id: number; result: Float32Array[] | number[] }
  | { type: 'error'; id: number; message: string };

const send = (reply: Reply) => postMessage(reply);
let models: Promise<{ embed: Embed; rerank?: Rerank }> | undefined;

async function load() {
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
  const base = new URL(/* @vite-ignore */ `${import.meta.env.DEV ? '/' : '../'}models/`, import.meta.url);
  const [model, second, vocab, wasm] = await Promise.all([
    get(new URL('minilm/model.int8.onnx', base).href).then((b) => b.arrayBuffer()),
    get(new URL('reranker/model.int8.onnx', base).href).then((b) => b.arrayBuffer(), () => undefined), // search works without it
    get(new URL('minilm/vocab.txt', base).href).then((b) => b.text()),
    get(new URL(wasmUrl, import.meta.url).href).then((b) => b.arrayBuffer()),
  ]);
  return { embed: await createEmbedder({ model, vocab, wasm }), rerank: second && (await createReranker({ model: second, vocab, wasm }).catch(() => undefined)) };
}

let queue: Promise<unknown> = Promise.resolve();

onmessage = ({ data: { id, texts, query } }: MessageEvent<Request>) => {
  queue = queue.then(async () => {
    try {
      const { embed, rerank } = await (models ??= load());
      const result = query === undefined ? await embed(texts, (done) => send({ type: 'progress', id, done })) : ((await rerank?.(query, texts)) ?? []);
      send({ type: 'done', id, result });
    } catch (e) {
      models = undefined; // let the next request try the download again
      send({ type: 'error', id, message: e instanceof Error ? e.message : String(e) });
    }
  });
};
