import { classify, DEFINES } from './classify';
import type { Box, Clause, Policy } from './types';

/** One text run as pdf.js reports it, with y measured from the top of the page. */
export interface Run {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageText {
  width: number;
  height: number;
  runs: Run[];
}

interface Line extends Box {
  text: string;
  /** Distance from the left edge of its column. */
  indent: number;
  /** Width of its column. */
  column: number;
}

const MAX_CHARS = 1100; // about 256 WordPiece tokens, where MiniLM stops reading

const MARKER_ONLY = /^\s*(?:(?:def|section|clause|article)\.?\s*)?(?:\(?[a-z\d]{1,4}\s?[.)]{1,2}|\d{1,2}(?:\.\d{1,2})+\.?|[•▪●○\uf0b7\uf0a7])\s*$/i;

/** Joins runs that share a baseline. A wide gap starts a new line, which is what keeps columns apart. */
function toLines({ runs }: PageText, page: number): Line[] {
  const lines: Line[] = [];
  const sorted = runs.filter((r) => r.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Run[][] = [];
  for (const run of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - run.y) < run.h * 0.4) row.push(run);
    else rows.push([run]);
  }
  for (const row of rows) {
    let line: Line | undefined;
    for (const run of row.sort((a, b) => a.x - b.x)) {
      const gap = line ? run.x - (line.x + line.w) : 0;
      // "Def. 28." or "ii." often sits in its own narrow column, well clear of the words it numbers.
      const reach = line && MARKER_ONLY.test(line.text) ? 60 : run.h * 1.2;
      if (!line || gap > reach) {
        line = { page, x: run.x, y: run.y, w: run.w, h: run.h, text: run.str, indent: 0, column: 0 };
        lines.push(line);
      } else {
        line.text += (gap > run.h * 0.15 && !/\s$/.test(line.text) ? ' ' : '') + run.str;
        line.w = run.x + run.w - line.x;
        line.h = Math.max(line.h, run.h);
      }
    }
  }
  return lines;
}

/** Reads two-column pages down the left column first, then the right. */
function readingOrder(lines: Line[], width: number): Line[] {
  const mid = width / 2;
  const crossing = lines.filter((l) => l.x < mid - 6 && l.x + l.w > mid + 6);
  const left = lines.filter((l) => l.x + l.w <= mid + 6);
  const right = lines.filter((l) => l.x >= mid - 6);
  const settle = (group: Line[]) => {
    const start = Math.min(...group.map((l) => l.x));
    const column = Math.max(...group.map((l) => l.x + l.w)) - start;
    return group.map((l) => ({ ...l, indent: l.x - start, column }));
  };
  if (crossing.length > lines.length * 0.2 || left.length < 6 || right.length < 6) return settle(lines);
  const top = Math.min(left[0].y, right[0].y);
  const across = settle(crossing);
  return [...across.filter((l) => l.y <= top), ...settle(left), ...settle(right), ...across.filter((l) => l.y > top)];
}

/** Drops running headers and footers: the same words (page numbers aside) at the same height on most pages. */
function dropFurniture(pages: Line[][]): Line[][] {
  const key = (l: Line) => `${Math.round(l.y / 4)}|${l.text.replace(/\d+/g, '#').trim()}`;
  const seen = new Map<string, number>();
  for (const page of pages) for (const k of new Set(page.map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
  const most = Math.max(2, pages.length * 0.5);
  return pages.map((page) => page.filter((l) => seen.get(key(l))! < most));
}

type Style = 'number' | 'letter' | 'capital' | 'roman';
interface Marker {
  style: Style;
  value: number[];
  label: string;
  rest: string;
}

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'];

/** Every way to read the start of a line as a list marker. "i." is both a roman one and the ninth letter. */
function markers(text: string): Marker[] {
  const found: Marker[] = [];
  const add = (style: Style, value: number[], label: string, rest: string) => found.push({ style, value, label, rest: rest.trim() });
  let m = text.match(/^(?:(?:section|clause|article|part)\s+)?(\d{1,2}(?:\.\d{1,2}){1,3})(?:[.):]\s*|\s+)(.+)$/i);
  if (m && /^["“‘'(A-Z₹]/.test(m[2])) add('number', m[1].split('.').map(Number), m[1], m[2]);
  m = text.match(/^(?:(?:def|section|clause|article|part)\.?\s*)?(\d{1,3})\s?[.):]{1,2}\s*(?=\D)(.+)$/i) ?? text.match(/^(\d{1,2})\s+(?=[A-Z][A-Za-z])(.{3,60})$/);
  if (m) add('number', [Number(m[1])], m[1], m[2]);
  m = text.match(/^\(?([ivx]{1,5})\s?[.)]{1,2}\s+(.+)$/);
  if (m && ROMAN.includes(m[1])) add('roman', [ROMAN.indexOf(m[1]) + 1], m[1], m[2]);
  m = text.match(/^\(?([a-z])\s?[.)]{1,2}\s+(.+)$/);
  if (m) add('letter', [m[1].charCodeAt(0) - 96], m[1], m[2]);
  m = text.match(/^\(?([A-Z])\s?[.)]{1,2}\s+(.+)$/);
  if (m) add('capital', [m[1].charCodeAt(0) - 64], m[1], m[2]);
  return found;
}

interface Node {
  style?: Style;
  value: number[];
  id: string;
  title: string;
  /** The heading above it that has no number of its own. */
  banner: string;
  indent: number;
  lines: Line[];
  children: Node[];
}

const isPrefix = (a: number[], b: number[]) => a.length < b.length && a.every((v, i) => v === b[i]);
const MAX_DEPTH = 4;
const startsList = (value: number[]) => value.at(-1) === 1 && value.slice(1).every((v) => v === 1);

/** 0 when `next` does not follow `prev`, 1 when it skips a number or two, 2 when it is the very next one. */
function follows(prev: number[], next: number[]): 0 | 1 | 2 {
  const depth = next.findIndex((v, i) => v !== prev[i]);
  if (depth < 0) return 0;
  const step = next[depth] - (prev[depth] ?? 0);
  if (step < 1 || step > 3 || next.slice(depth + 1).some((v) => v !== 1)) return 0;
  return step === 1 ? 2 : 1;
}

const BANNER = /exclusion|definition|condition|cover|benefit|preamble|limit|waiting|claim|general|section|schedule|scope|term|exception|renewal/i;

function isBanner(line: Line, bodySize: number): boolean {
  const text = line.text.trim();
  if (text.length < 4 || text.length > 80 || /[.;,]$/.test(text)) return false;
  if (/^(?:section|part|chapter)\s+[\dA-Z]+\b/i.test(text) && line.w < line.column * 0.8) return true;
  if (line.h > bodySize * 1.12) return /[A-Za-z]{4}/.test(text);
  return text === text.toUpperCase() && /[A-Z]{4}/.test(text) && BANNER.test(text);
}

/**
 * Rebuilds the document's outline from its list markers. A marker joins the open list it continues,
 * preferring one at the same indent, or opens a new list inside the clause above it. Anything else is
 * wording. That is what stops "7.5 dioptres" at the start of a wrapped line from becoming clause 7.5.
 */
function outline(lines: Line[], bodySize: number): Node[] {
  const roots: Node[] = [];
  let open: Node[] = []; // path from a root to the clause being read
  let banner = '';

  lines.forEach((line, i) => {
    const text = line.text.replace(/\s+/g, ' ').trim();
    const before = open.at(-1)?.lines.at(-1)?.text.trim() || '.';
    const settled = /[.;:!?”")-]$/.test(before);
    let best: { marker: Marker; depth: number; score: number } | undefined;
    for (const marker of markers(text)) {
      // "5. CUMULATIVE BONUS" after a list of four notes continues the sections, not the notes.
      const heading = line.h > bodySize * 1.12 || (/[A-Z]{4}/.test(marker.rest) && marker.rest === marker.rest.toUpperCase());
      open.forEach((node, depth) => {
        if (node.style !== marker.style) return;
        const fit = follows(node.value, marker.value);
        if (!fit || (fit === 1 && !settled)) return;
        const inside = isPrefix(node.value, marker.value);
        const score = fit * 2 + +(marker.value.length === node.value.length) + (inside || heading || Math.abs(node.indent - line.indent) < 8 ? 3 : 0) + (heading ? -depth : depth) / 10;
        // 3.1 goes inside 3, while 3.2 takes the place of 3.1.
        if (!best || score > best.score) best = { marker, depth: inside ? depth + 1 : depth, score };
      });
    }
    if (!best) {
      const marker = markers(text).find((m) => startsList(m.value) || (!open.some((n) => n.style) && m.style === 'number'));
      if (marker && (settled || marker.style === 'number')) {
        // Numbering that starts over at the margin is a new part of the document, not a list inside the last clause.
        // Inside 7.3 a plain "1)" is a list, whatever its margin.
        const twin = open.some((n) => n.value.length > marker.value.length)
          ? -1
          : open.findIndex((n) => n.style === marker.style && line.indent <= n.indent + 4 && n.value[0] > 2);
        // Nobody nests lists five deep. By then an earlier list has ended without saying so.
        best = { marker, depth: twin < 0 ? Math.min(open.length, MAX_DEPTH) : twin, score: 0 };
      }
    }

    if (!best) {
      if (isBanner(line, bodySize)) {
        banner = text;
        open = [];
        return;
      }
      if (!open.length) {
        const free: Node = { value: [], id: `p${line.page}`, title: '', banner, indent: line.indent, lines: [], children: [] };
        roots.push(free);
        open = [free];
      }
      open.at(-1)!.lines.push({ ...line, text });
      return;
    }

    const { marker } = best;
    // 6.1 never belongs under section 4, however the headings between them were set.
    const stray = marker.value.length > 1 ? open.findIndex((n) => n.style === 'number' && !isPrefix(n.value, marker.value)) : -1;
    const depth = stray < 0 ? best.depth : Math.min(best.depth, stray);
    open = open.slice(0, depth);
    if (open.at(-1) && !open.at(-1)!.style) open = [];
    const parent = open.at(-1);
    const id = marker.value.length > 1 || !parent ? marker.label : `${parent.id}(${marker.label})`;
    const next = lines[i + 1]?.text.trim() ?? '';
    const alone =
      marker.rest.length < 80 && !/(?:[.;,]|:\s?-?)$/.test(marker.rest) && (line.w < line.column * 0.8 || line.h > bodySize * 1.12) &&
      (/^["“‘'(A-Z₹•]/.test(next) || markers(next).length > 0);
    const inline = alone ? null : marker.rest.match(/^([^.;]{3,60}?)\s?(?::-?| [–—-])\s(.+)$/);
    const node: Node = {
      ...marker,
      id,
      title: (alone ? marker.rest : (inline?.[1] ?? '')).replace(/\s*:?-?$/, ''),
      banner,
      indent: line.indent,
      // The title line keeps its box so the highlight covers it, but its words stay out of the text.
      lines: [{ ...line, text: alone ? '' : (inline?.[2] ?? marker.rest) }],
      children: [],
    };
    (parent?.children ?? roots).push(node);
    open.push(node);
  });
  return roots;
}

const join = (lines: Line[]) =>
  lines
    .map((l) => l.text.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/(\p{L})- (?=\p{Ll})/gu, '$1-')
    .replace(/\s+/g, ' ')
    .trim();

interface Draft {
  id: string;
  title: string;
  section: string;
  lead: string;
  lines: Line[];
}

const size = (n: Node): number => join(n.lines).length + n.title.length + n.children.reduce((sum, c) => sum + size(c), 0);
const flat = (n: Node): Line[] => [
  ...n.lines,
  ...n.children.flatMap((c) => {
    const [first, ...rest] = flat(c);
    return [{ ...first, text: `(${c.id.match(/([^()]+)\)?$/)![1]}) ${[c.title, first.text].filter(Boolean).join(': ')}` }, ...rest];
  }),
];

/** The end of a long lead-in, from a whole word on. */
const tail = (text: string, max: number) => (text.length <= max ? text : `… ${text.slice(-max).replace(/^\S*\s/, '')}`);

/**
 * Cuts the outline into clauses. A short clause keeps its list. In a longer one each item stands alone
 * and carries the sentence that introduces it, because "(b) hernia of any type" means nothing by itself.
 */
function cut(n: Node, section: string, lead: string, root = false): Draft[] {
  const own = join(n.lines);
  if (!n.children.length || (size(n) <= 350 && !n.children.some((c) => c.value.length > 1))) {
    const lines = flat(n);
    if (join(lines)) return chop({ id: n.id, title: n.title, section, lead, lines }, !n.style);
    // A heading with nothing under it is an entry on a contents page, unless a sentence leads into it.
    return lead ? [{ id: n.id, title: '', section, lead, lines: [{ ...n.lines[0], text: n.title }] }] : [];
  }
  const top = root && n.title ? `${n.id} ${n.title}` : section;
  // A long introduction is a clause in its own right. Its closing sentence still leads the list.
  const long = own.length > 300;
  const intro = tail([lead, long ? own.split(/(?<=\.)\s/).at(-1)! : own].filter(Boolean).join(' '), 300);
  const named = (c: Node) => (c.value.length < 2 && !c.title ? { ...c, title: n.title } : c);
  return [
    ...(long ? chop({ id: n.id, title: n.title, section: top, lead, lines: n.lines }) : []),
    ...n.children.flatMap((c) => cut(named(c), top, intro)),
  ];
}

/** Keeps every clause within what the embedder can read, breaking at a sentence or bullet where it can. */
function chop(d: Draft, loose = false): Draft[] {
  const parts: Draft[] = [];
  let length = 0;
  for (const line of d.lines) {
    const last = parts.at(-1)?.lines.at(-1);
    const ended = /[.;:]$/.test(last?.text ?? '') || /^[•▪●\uf0b7]/.test(line.text);
    const defines = ended && DEFINES.test(line.text);
    const paragraph = loose && ended && length > 200 && last && line.y - last.y > line.h * 1.8;
    if (!parts.length || defines || paragraph || (length > MAX_CHARS * 0.6 && ended) || length + line.text.length > MAX_CHARS) {
      // An unnumbered definition owes nothing to the clause that happens to come before it.
      parts.push({ ...d, ...(defines && { title: '', lead: '' }), id: parts.length ? `${d.id} part ${parts.length + 1}` : d.id, lines: [] });
      length = 0;
    }
    parts.at(-1)!.lines.push(line);
    length += line.text.length + 1;
  }
  return parts;
}

const POINTER = /\b(clauses?|sections?|articles?|paragraphs?)\s+(\d+(?:\.\d+)*(?:\([a-z]\))?(?:(?:\s*,\s*|\s+and\s+|\s+or\s+)\d+(?:\.\d+)*(?:\([a-z]\))?)*)/gi;

export function pointers(text: string): string[] {
  return [...text.matchAll(POINTER)].flatMap((m) => m[2].split(/\s*,\s*|\s+and\s+|\s+or\s+/));
}

function mergeBoxes(lines: Line[]): Box[] {
  const boxes: Box[] = [];
  for (const { page, x, y, w, h } of lines) {
    const b = boxes.at(-1);
    if (b && b.page === page && y > b.y && y - (b.y + b.h) < h * 1.6 && x < b.x + b.w && x + w > b.x) {
      const right = Math.max(b.x + b.w, x + w);
      b.x = Math.min(b.x, x);
      b.w = right - b.x;
      b.h = y + h - b.y;
    } else boxes.push({ page, x, y, w, h });
  }
  return boxes;
}

export function parsePages(pages: PageText[], fallbackTitle: string): Policy {
  const raw = pages.map((p, i) => toLines(p, i + 1));
  const lines = dropFurniture(raw)
    .flatMap((page, i) => readingOrder(page, pages[i].width))
    .filter((l) => !/\.{5,}|(?:\. ){4,}/.test(l.text)); // contents pages
  if (lines.reduce((n, l) => n + l.text.length, 0) < 200) {
    throw new Error('This PDF has no readable text. It is probably a scan, and Proviso cannot read scans yet.');
  }
  // The body size is the height most characters are set in.
  const heights = new Map<number, number>();
  for (const l of lines) heights.set(Math.round(l.h * 2) / 2, (heights.get(Math.round(l.h * 2) / 2) ?? 0) + l.text.length);
  const bodySize = [...heights].sort((a, b) => b[1] - a[1])[0][0];

  const seen = new Set<string>();
  const clauses: Clause[] = outline(lines, bodySize)
    .flatMap((root) => cut(root, root.banner, '', true))
    .map((d) => {
      const text = join(d.lines);
      const { page } = d.lines[0];
      // Many policies restart at 1 in every section, so a repeated number also gets its page.
      let id = d.id;
      if (seen.has(id) || /^p\d+$/.test(id)) id = /^p\d+$/.test(id) ? `${id}-1` : `${id} p${page}`;
      for (let n = 2; seen.has(id); n++) id = `${d.id.startsWith('p') ? d.id : `${d.id} p${page}`}-${n}`;
      seen.add(id);
      const { title, section, lead } = d;
      return {
        id, title, section, lead, text, page,
        kind: classify(section, lead, text, title),
        boxes: mergeBoxes(d.lines),
        refs: pointers(`${lead} ${text}`),
      };
    })
    .filter((c) => c.text.length > 2);

  const biggest = raw[0].reduce((a, b) => (b.h > a.h ? b : a), raw[0][0]);
  return { title: biggest.h > bodySize * 1.3 ? biggest.text.trim() : fallbackTitle, pages: pages.length, clauses };
}

/** Structural type so the browser build and the Node build of pdf.js both fit. */
export interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<{
    getViewport(o: { scale: number }): { width: number; height: number };
    getTextContent(): Promise<{ items: unknown[] }>;
  }>;
}

export async function readPdf(pdf: PdfDocument, fallbackTitle: string): Promise<Policy> {
  const pages: PageText[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const runs = (items as { str?: string; transform: number[]; width: number; height: number }[])
      .filter((i) => i.str !== undefined)
      .map((i) => {
        const h = i.height || Math.abs(i.transform[3]);
        return { str: i.str!, x: i.transform[4], y: height - i.transform[5] - h, w: i.width, h };
      });
    pages.push({ width, height, runs });
  }
  return parsePages(pages, fallbackTitle);
}
