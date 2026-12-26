import * as ort from 'onnxruntime-web/wasm';

const MAX_TOKENS = 256;
/** BERT splits on Unicode punctuation and ASCII symbols. Other symbols, such as ₹, stay attached. */
const PUNCT = /[\p{P}$+<=>^`|~]/u;
const CJK = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/u;

/** BERT uncased WordPiece, the tokenizer all-MiniLM-L6-v2 was trained with. */
export class WordPiece {
  private vocab = new Map<string, number>();

  constructor(vocabFile: string) {
    vocabFile.split('\n').forEach((token, i) => token && this.vocab.set(token.replace(/\r$/, ''), i));
  }

  encode(text: string): number[] {
    const id = (t: string) => this.vocab.get(t)!;
    const clean = text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
    let spaced = '';
    for (const ch of clean) spaced += PUNCT.test(ch) || CJK.test(ch) ? ` ${ch} ` : ch;

    const ids: number[] = [];
    for (const word of spaced.split(/\s+/)) {
      if (!word) continue;
      const pieces: number[] = [];
      let start = 0;
      while (start < word.length) {
        let end = word.length;
        while (end > start && !this.vocab.has((start ? '##' : '') + word.slice(start, end))) end--;
        if (end === start) break;
        pieces.push(id((start ? '##' : '') + word.slice(start, end)));
        start = end;
      }
      ids.push(...(start < word.length ? [id('[UNK]')] : pieces));
    }
    return [id('[CLS]'), ...ids.slice(0, MAX_TOKENS - 2), id('[SEP]')];
  }
}

export type Embed = (texts: string[], onProgress?: (done: number) => void) => Promise<Float32Array[]>;

/** How well each text answers the query. Higher is better, and only the order means anything. */
export type Rerank = (query: string, texts: string[]) => Promise<number[]>;

interface Files { model: ArrayBuffer; vocab: string; wasm: ArrayBuffer }

/** Loads a BERT model. What it returns takes the tokens of a text, or of a pair whose second half starts at `second`. */
async function bert(files: Files) {
  ort.env.wasm.wasmBinary = files.wasm;
  ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which static hosts rarely send
  const session = await ort.InferenceSession.create(files.model, { executionProviders: ['wasm'] });
  return async (ids: number[], second = ids.length) => {
    const tensor = (fill: (i: number) => number) =>
      new ort.Tensor('int64', BigInt64Array.from(ids, (_, i) => BigInt(fill(i))), [1, ids.length]);
    const result = await session.run({
      input_ids: tensor((i) => ids[i]),
      attention_mask: tensor(() => 1),
      token_type_ids: tensor((i) => (i < second ? 0 : 1)),
    });
    return Object.values(result)[0].data as Float32Array;
  };
}

/** A cross-encoder. It reads the query and a text together, so it is sharper than comparing two vectors, and slower. */
export async function createReranker(files: Files): Promise<Rerank> {
  const tokenizer = new WordPiece(files.vocab);
  const run = await bert(files);
  return async (query, texts) => {
    const q = tokenizer.encode(query);
    const scores: number[] = [];
    for (const text of texts) scores.push((await run([...q, ...tokenizer.encode(text).slice(1)], q.length))[0]);
    return scores;
  };
}

export async function createEmbedder(files: Files): Promise<Embed> {
  const tokenizer = new WordPiece(files.vocab);
  const run = await bert(files);
  return async (texts, onProgress) => {
    const out: Float32Array[] = [];
    for (const text of texts) {
      const ids = tokenizer.encode(text);
      out.push(meanPool(await run(ids), ids.length));
      onProgress?.(out.length);
    }
    return out;
  };
}

function meanPool(hidden: Float32Array, tokens: number): Float32Array {
  const size = hidden.length / tokens;
  const v = new Float32Array(size);
  for (let t = 0; t < tokens; t++) for (let d = 0; d < size; d++) v[d] += hidden[t * size + d];
  return normalise(v);
}

export function normalise(v: Float32Array): Float32Array {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

export function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
