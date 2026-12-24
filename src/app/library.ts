import type { Policy } from '../rag/types';

/** Bump when parsing changes, so saved policies are read again from their PDF. */
const VERSION = 2;

export interface Saved {
  id: string;
  name: string;
  addedAt: number;
  bytes: ArrayBuffer;
  policy: Policy;
  vectors?: Float32Array[];
  version: number;
  /** Policy start date as typed, YYYY-MM-DD. */
  startsOn?: string;
}

let open: Promise<IDBDatabase> | undefined;

function db(): Promise<IDBDatabase> {
  return (open ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('proviso', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('policies', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await db()).transaction('policies', mode);
  const request = work(tx.objectStore('policies'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const listPolicies = async (): Promise<Saved[]> =>
  (await run<Saved[]>('readonly', (s) => s.getAll())).filter((p) => p.version === VERSION).sort((a, b) => b.addedAt - a.addedAt);
export const savePolicy = (p: Omit<Saved, 'version'>) => run('readwrite', (s) => s.put({ ...p, version: VERSION }));
export const deletePolicy = (id: string) => run('readwrite', (s) => s.delete(id));
