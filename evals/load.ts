// Loads the engine under Node with the same model, WASM runtime and PDF parser the browser uses.
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createEmbedder, createReranker } from '../src/rag/embed';
import { readPdf } from '../src/rag/parse';

const root = new URL('../', import.meta.url).pathname;
const bytes = (path: string) => {
  const b = readFileSync(root + path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

const files = (model: string) => ({
  model: bytes(`public/models/${model}/model.int8.onnx`),
  vocab: readFileSync(root + 'public/models/minilm/vocab.txt', 'utf8'), // both models use this one
  wasm: bytes('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
});
export const loadEmbedder = () => createEmbedder(files('minilm'));
export const loadReranker = () => createReranker(files('reranker'));

export async function loadPolicy(name: string) {
  const pdf = await getDocument({ data: new Uint8Array(bytes(`public/samples/${name}.pdf`)), verbosity: 0 }).promise;
  return readPdf(pdf, name);
}
