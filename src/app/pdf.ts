import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = new URL(workerUrl, import.meta.url).href;

/** pdf.js takes ownership of the bytes it is given, so it gets a copy. */
export const openPdf = (bytes: ArrayBuffer): Promise<PDFDocumentProxy> =>
  getDocument({ data: new Uint8Array(bytes.slice(0)), verbosity: 0 }).promise;
