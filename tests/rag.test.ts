import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import fixture from './minilm.fixture.json';
import golden from '../evals/golden.json';
import { loadEmbedder, loadPolicy, loadReranker } from '../evals/load';
import { buildPrompt, checkPoints, newFigures, type Answer } from '../src/rag/answer';
import { TOPICS } from '../src/app/samples';
import { classify } from '../src/rag/classify';
import { WordPiece, type Embed } from '../src/rag/embed';
import { figures, opensOn, waits } from '../src/rag/figures';
import { parsePages, pointers } from '../src/rag/parse';
import { redact } from '../src/rag/redact';
import { buildIndex, passage, search, shortlist, type Index } from '../src/rag/retrieve';
import { score } from '../src/rag/score';
import { heading } from '../src/ui/bits';
import { curl } from '../src/ui/curl';
import { WAITS } from '../src/app/home';
import { SAMPLES } from '../src/app/samples';

let embed: Embed;
const index: Record<string, Index> = {};

beforeAll(async () => {
  embed = await loadEmbedder();
  for (const name of ['health', 'essential', 'travel']) {
    const policy = await loadPolicy(name);
    index[name] = buildIndex(policy, await embed(policy.clauses.map(passage)));
  }
}, 60_000);

const ask = async (name: string, q: string) => search(index[name], q, (await embed([q]))[0]);

describe('embedding', () => {
  it('tokenizes and embeds like the reference Python implementation', async () => {
    const tokenizer = new WordPiece(readFileSync('public/models/minilm/vocab.txt', 'utf8'));
    const vectors = await embed(fixture.map((f) => f.text));
    fixture.forEach((f, i) => {
      expect(tokenizer.encode(f.text)).toEqual(f.ids);
      f.vec.forEach((x, d) => expect(vectors[i][d]).toBeCloseTo(x, 1));
    });
  });
});

describe('home page', () => {
  // After changing the sample or the parser, `npx vitest run -u` writes the file again.
  it('flies the clauses of the sample health policy as they are', async () => {
    const sheets = index.health.policy.clauses.map((c) => ({ id: c.id, kind: c.kind, title: heading(c), text: [c.lead, c.text].filter(Boolean).join(' ') }));
    await expect(JSON.stringify(sheets, null, 1)).toMatchFileSnapshot('../src/app/clauses.json');
  });
  it('quotes the waiting periods, terms and letter as the samples have them', () => {
    const real = waits(index.health.policy);
    for (const { id, amount, unit } of WAITS) expect(real.find((w) => w.clause.id === id)).toMatchObject({ amount, unit });
    const wording = (name: string, ids: string[]) => index[name].policy.clauses.filter((c) => ids.some((id) => c.id === id || c.id.startsWith(`${id}(`))).map((c) => `${c.lead} ${c.text}`).join(' ');
    expect(SAMPLES[1].letter).toMatch(/kidney.*fourteen months.*clause 5\.3/s);
    expect(wording('essential', ['5.3'])).toMatch(/12 months of continuous cover have passed.*stones in the kidney or gall bladder/s);
  });
});

describe('parsing', () => {
  it.each(['health', 'essential', 'travel'])('recovers every clause of the %s PDF word for word', (name) => {
    const source = readFileSync(`scripts/policies/${name}.txt`, 'utf8').matchAll(/^(\d+\.\d+) (.+?) \| (.+)$/gm);
    const { clauses } = index[name].policy;
    for (const [, id, title, text] of source) {
      const own = clauses.filter((c) => c.id === id || c.id.startsWith(`${id}(`));
      const joined = own.length > 1 ? `${own[0].lead} ${own.map((c) => `${c.id.slice(id.length)} ${c.text}`).join(' ')}` : own[0]?.text;
      expect([id, own[0]?.title, joined]).toEqual([id, title, text]);
    }
  });

  it('falls back to paragraphs when nothing is numbered, and rejects scans', () => {
    const sentence = 'We will pay for repairs to your roof after a storm if you report it within 7 days.';
    const runs = Array.from({ length: 12 }, (_, i) => ({ str: sentence, x: 50, y: 50 + i * 40, w: 400, h: 10 }));
    const policy = parsePages([{ width: 600, height: 800, runs }], 'Home');
    expect(policy.clauses.length).toBeGreaterThan(3);
    expect(policy.clauses[0].id).toBe('p1-1');
    expect(() => parsePages([{ width: 600, height: 800, runs: [] }], 'Scan')).toThrow(/scan/);
  });

  describe('layouts found in real insurers’ PDFs', () => {
    const page = (rows: (string | [number, string])[]) => ({
      width: 600,
      height: 800,
      runs: rows.map((row, i) => {
        const [x, str] = typeof row === 'string' ? [50, row] : row;
        return { str, x, y: 40 + i * 14, w: Math.min(str.length * 5, 500), h: 10 };
      }),
    });
    const filler = 'This sentence only makes the document long enough to be read as a policy and not as a scanned image of one.';
    const read = (rows: (string | [number, string])[]) => parsePages([page([...rows, filler, filler])], 'Policy').clauses;

    it('lets numbering restart under a new heading, with unique ids', () => {
      const clauses = read(['SECTION A DEFINITIONS', '1. Accident means a sudden event.', '2. Illness means a sickness.', '3. Injury means bodily harm.', 'SECTION B EXCLUSIONS', '1. War and warlike acts.', '2. Cosmetic surgery of any kind.']);
      expect(clauses.map((c) => [c.id, c.kind])).toEqual([
        ['1', 'definition'], ['2', 'definition'], ['3', 'definition'], ['1 p1', 'exclusion'], ['2 p1', 'exclusion'],
      ]);
    });

    it('gives every item of an exclusion list the sentence that leads into it', () => {
      const items = ['a. ', 'b. ', 'c. '].map((m) => [70, `${m}Any loss of the ${m} kind, described at enough length that the list as a whole is worth splitting up, whatever its cause.`] as [number, string]);
      const clauses = read(['4. The Company shall not be liable for:', ...items]);
      expect(clauses.slice(0, 3).map((c) => [c.id, c.kind, c.lead])).toEqual(['a', 'b', 'c'].map((m) => [`4(${m})`, 'exclusion', 'The Company shall not be liable for:']));
    });

    it('keeps a plain list inside a decimal clause and carries on with the next clause', () => {
      const clauses = read(['7.3 Obesity: We will not pay for surgery unless:', ...[1, 2, 3, 4].map((n) => `${n}) condition number ${n} is met, as a doctor has recorded in writing for the insurer, before the surgery takes place.`), '7.4 Maternity: Medical expenses traceable to childbirth.']);
      expect(clauses.map((c) => c.id).slice(0, 5)).toEqual(['7.3(1)', '7.3(2)', '7.3(3)', '7.3(4)', '7.4']);
    });

    it('takes a heading in capitals as the next section, not the next item of the list above it', () => {
      const note = 'an item in the notes that is long enough for the list to be split into clauses of its own when it is read.';
      const clauses = read(['2. BENEFITS', '2.1 Room rent: We will pay for a room.', `1. ${note}`, `2. ${note}`, `3. ${note}`, `4. ${note}`, '3. EXCLUSIONS', '3.1 War: Loss caused by war.']);
      expect(clauses.find((c) => c.id === '3.1')).toMatchObject({ section: '3 EXCLUSIONS', kind: 'exclusion' });
    });

    it('reads numbers with no space after them, skips contents entries and splits off unnumbered definitions', () => {
      const clauses = read(['3.1 Emergency Air Ambulance', '3.2 Daily Cash', '3.27.Injury means accidental bodily harm.', 'Migration means moving to another product.']);
      expect(clauses.some((c) => /Ambulance/.test(c.text))).toBe(false);
      expect(clauses.find((c) => c.text.startsWith('Migration means'))?.kind).toBe('definition');
    });

    it('never makes a clause longer than the embedder can read', () => {
      expect(Math.max(...read(Array.from({ length: 50 }, () => filler.replace('.', ','))).map((c) => c.text.length))).toBeLessThanOrEqual(1100);
    });
  });

  it('does not take a wrapped number for a clause', () => {
    expect(index.health.policy.clauses.some((c) => c.id === '7.5' && /dioptres/.test(c.text))).toBe(false);
  });

  it('reads cross-references', () => {
    expect(pointers('See clause 5.5 for the limit, Sections 3, 4 and 5, and clause 6.3(a).')).toEqual(['5.5', '3', '4', '5', '6.3(a)']);
  });
});

describe('classifying', () => {
  it.each([
    ['We will pay up to $400 for dental treatment.', 'grant'],
    ['We will not pay for cosmetic surgery.', 'exclusion'],
    ['We will not pay for hernia until 24 months of continuous cover have passed.', 'wait'],
    ['We will cover skiing only if You paid the additional premium.', 'limit'],
    ['You must notify Us within 24 hours.', 'duty'],
    ['“Trip” means a journey that begins at home.', 'definition'],
  ])('%s', (text, kind) => expect(classify('', '', text)).toBe(kind));
});

describe('figures', () => {
  it('finds amounts, percentages and time limits', () => {
    expect(figures('We pay ₹1,50,000 or 20% within 24 hours, clause 5.3.')).toEqual(['₹1,50,000', '20%', '24 hours']);
  });

  it('dates the end of each waiting period', () => {
    const cataract = waits(index.health.policy).find((w) => w.clause.id === '6.3(a)')!;
    expect(opensOn(new Date(2025, 3, 1), cataract)).toEqual(new Date(2027, 3, 1));
    const [ped] = waits({ title: '', pages: 1, clauses: [{ ...cataract.clause, lead: '', text: 'Excluded until the expiry of 36 (thirty six) months of cover.' }] });
    expect(ped).toMatchObject({ amount: 36, unit: 'month' });
    expect(opensOn(new Date(2025, 0, 31), { amount: 1, unit: 'month' })).toEqual(new Date(2025, 1, 28));
  });
});

describe('retrieval', () => {
  it('brings the waiting period and the cap along with the promise', async () => {
    const ids = (await ask('health', 'Can my father get his cataract operated in the first year?')).hits.map((h) => h.clause.id);
    expect(ids).toEqual(expect.arrayContaining(['3.4', '6.3(a)', '5.2']));
  });

  it('follows cross-references and says so', async () => {
    const { hits } = await ask('health', 'We are expecting a baby. What will the policy pay?');
    expect(hits.some((h) => h.via.how === 'cites' || h.via.how === 'cited-by')).toBe(true);
  });

  it('puts a clause named in the question first', async () => {
    expect((await ask('health', 'What does clause 9.2 mean?')).hits[0]).toMatchObject({ clause: { id: '9.2' }, via: { how: 'named' } });
  });

  it('scores a passage against a question like the reference implementation', async () => {
    const rerank = await loadReranker();
    // The example and scores on the model's own page. The int8 copy is a little off.
    const [yes, no] = await rerank('How many people live in Berlin?', ['Berlin had a population of 3,520,031 registered inhabitants in an area of 891.82 square kilometers.', 'Berlin is well known for its museums.']);
    expect(Math.abs(yes - 8.61)).toBeLessThan(0.5);
    expect(Math.abs(no + 4.32)).toBeLessThan(0.5);

    const vectors = await embed(golden.travel.map((g) => g.q));
    const again: number[][] = [];
    for (const [i, { q }] of golden.travel.entries()) again.push(await rerank(q, shortlist(index.travel, q, vectors[i])));
    const [before, after] = (['linked', 'reranked'] as const).map((mode) => score(index.travel, golden.travel, vectors, mode, again));
    expect(after.complete).toBeGreaterThanOrEqual(before.complete);
    expect(after.mrr).toBeGreaterThan(before.mrr);
    // Without its scores, as when the model did not load, it finds what linked search does.
    expect(score(index.travel, golden.travel, vectors, 'reranked').mrr).toBe(before.mrr);
  }, 60_000);

  it('beats plain dense search on the held-out policy', async () => {
    const vectors = await embed(golden.travel.map((g) => g.q));
    const linked = score(index.travel, golden.travel, vectors, 'linked');
    expect(linked.complete).toBeGreaterThan(score(index.travel, golden.travel, vectors, 'dense').complete);
    expect(linked.complete).toBeGreaterThanOrEqual(0.85);
  });
});

describe('answer checks', () => {
  const answer = (points: Answer['points'], summary = ''): Answer => ({ verdict: 'covered', summary, points, ask: [], letter: '' });
  const quote = 'limited to ₹40,000 per eye';

  it('accepts a real quote and catches invented ones', async () => {
    const q = 'How much for cataract surgery?';
    const { hits } = await ask('health', q);
    const point = { side: 'takes' as const, clause: '5.2', quote, text: 'You get at most ₹40,000 for each eye.' };
    expect(
      checkPoints(
        answer([
          point,
          { ...point, quote: 'limited to ₹60,000 per eye' },
          { ...point, text: 'You get at most ₹60,000 for each eye.' },
          { ...point, clause: '99.1' },
          { ...point, quote: '' },
        ]),
        hits,
        q,
      ),
    ).toEqual(['ok', 'no-quote', 'new-figure', 'no-clause', 'no-quote']);
    expect(newFigures(answer([], 'You get ₹40,000, or ₹80,000 for both eyes.'), hits, q)).toEqual(['₹80,000']);
  });

  it('sends only the retrieved clauses', async () => {
    const { hits } = await ask('health', 'Is a root canal covered?');
    const { user } = buildPrompt('question', 'Is a root canal covered?', hits);
    expect(user.match(/<clause /g)).toHaveLength(hits.length);
  });
});

describe('redaction', () => {
  it('masks identifiers and keeps the amounts, dates and clause numbers an answer needs', () => {
    expect(redact('Policy HG/2023/0045812, PAN ABCDE1234F, call +91 98765 43210 or a.b@mail.co.in, Aadhaar 1234 5678 9012')).toBe(
      'Policy [number], PAN [number], call [number] or [email], Aadhaar [number]',
    );
    const kept = 'Clause 6.3(a): ₹5,00,000 or Rs100000 from 2026-03-04, 24 months, 01/04/2025 to 2027.';
    expect(redact(kept)).toBe(kept);
  });

  it('applies to everything sent to Claude', () => {
    expect(buildPrompt('rejection', 'Claim CLM-2026-88123 is rejected', []).user).toContain('Claim [number] is rejected');
  });
});

describe('comparison', () => {
  it('finds the clause that decides each topic in both health policies', async () => {
    const need: Record<string, [string, string]> = {
      'Room rent': ['5.1', '4.1'], 'Existing illness': ['6.2', '5.2'], 'Cataract surgery': ['5.2', '4.2'], 'Knee replacement': ['5.3', '4.6'],
      'Having a baby': ['5.5', '6.1'], 'Your share': ['5.7', '4.3'], 'Ambulance': ['5.4', '4.4'],
    };
    for (const { name, q } of TOPICS) {
      const found = await Promise.all((['health', 'essential'] as const).map((p) => ask(p, q)));
      found.forEach(({ hits }, i) => expect(hits.filter((h) => h.likely).map((h) => h.clause.id), name).toContain(need[name][i]));
    }
  });
});

it('a page being turned never reaches past its corner, at any size', () => {
  for (const width of [320, 390, 1360, 3840]) {
    for (let p = 0.01; p < 1; p += 0.01) {
      const { flat, front, back } = curl(width, 800, p);
      for (const shape of [front, back]) {
        for (const [, x, up] of shape.matchAll(/([^ (,]+)px calc\(100% - ([^ ]+)px\)/g)) {
          // It may pass the left side, which is off the screen, because the roll lies at a slant.
          expect(+x).toBeLessThanOrEqual(width + 0.1);
          expect(+up).toBeGreaterThanOrEqual(-0.1);
        }
      }
      expect(flat + front + back).not.toContain('NaN');
    }
  }
});
