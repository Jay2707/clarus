// Typesets scripts/policies/*.txt into real PDFs, so the demo policies go through the same parser as an upload.
// Needs Playwright with Chromium. The generated PDFs are committed, so this only runs when the wording changes.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const dir = new URL('./policies/', import.meta.url);
const out = new URL('../public/samples/', import.meta.url).pathname;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const browser = await chromium.launch();
for (const file of readdirSync(dir)) {
  const meta = {};
  let body = '';
  for (const line of readFileSync(new URL(file, dir), 'utf8').split('\n')) {
    if (line.startsWith('@')) {
      const [key, ...rest] = line.slice(1).split(' ');
      meta[key] = rest.join(' ');
    } else if (line.startsWith('# ')) {
      const [, num, title] = line.match(/^# (\d+) (.+)$/);
      body += `<h2>${num}. ${esc(title)}</h2>`;
    } else if (line.trim()) {
      const [, num, title, text] = line.match(/^([\d.]+) (.+?) \| (.+)$/);
      const [lead, ...items] = esc(text).split(/ (?=\([a-z]\) )/);
      body += `<p class="t"><b>${num} ${esc(title)}</b></p><p>${lead}</p>${items.map((i) => `<p class="i">${i}</p>`).join('')}`;
    }
  }
  const two = meta.columns === '2';
  const size = two ? 8.6 : 10.4;
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><title>${esc(meta.title)}</title><style>
    body{font:${size}pt/1.42 "${two ? 'Liberation Sans' : 'Liberation Serif'}";margin:0;color:#111}
    header{border-bottom:1.5pt solid #111;padding-bottom:10pt;margin-bottom:12pt}
    h1{font-size:22pt;margin:0 0 4pt}header p{margin:0}
    main{columns:${meta.columns};column-gap:22pt}
    h2{font-size:${size + 3}pt;margin:14pt 0 5pt;break-after:avoid}
    p{margin:0 0 6pt}.t{margin:0 0 1pt;break-after:avoid}.i{margin:0 0 2pt 14pt}
  </style><header><h1>${esc(meta.title)}</h1><p>${esc(meta.insurer)}. ${esc(meta.sub)}</p></header><main>${body}</main>`);
  await page.pdf({
    path: out + file.replace('.txt', '.pdf'),
    format: 'A4',
    margin: { top: '19mm', bottom: '19mm', left: '18mm', right: '18mm' },
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="font:7pt Liberation Sans;width:100%;padding:0 18mm;display:flex;justify-content:space-between"><span>Specimen. ${esc(meta.insurer)} is a fictional insurer.</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
}
await browser.close();
