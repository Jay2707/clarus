import { expect, test as base, type Page } from '@playwright/test';

// Every test fails on a console error, which includes anything the content security policy blocks.
const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
    await use(page);
    expect(problems).toEqual([]);
  },
});

const upload = async (page: Page, file = 'public/samples/health.pdf') => {
  await page.goto('/');
  await page.locator('.landing input[type=file]').setInputFiles(file);
};
const ask = async (page: Page, question: string) => {
  await page.getByLabel('What do you want to know?').fill(question);
  await page.getByRole('button', { name: 'Find the clauses' }).click();
  await expect(page.locator('.findings')).toBeVisible({ timeout: 60_000 });
};

test('stores nothing and sends nothing about the policy or the question', async ({ page, context }) => {
  const sent: string[] = [];
  context.on('request', (r) => {
    const url = new URL(r.url());
    if ((url.protocol.startsWith('http') && url.origin !== 'http://localhost:4173') || r.method() !== 'GET' || r.postData() || /diabetes/i.test(r.url())) sent.push(`${r.method()} ${r.url()}`);
  });
  await upload(page);
  await ask(page, 'I have had diabetes for ten years. When will it be covered?');
  await page.getByRole('tab', { name: 'Catches' }).click();
  await page.getByLabel('First day of your first policy').fill('2025-04-01');

  expect(sent).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(async () => ({
    local: localStorage.length, session: sessionStorage.length, databases: (await indexedDB.databases()).length, caches: (await caches.keys()).length,
  }))).toEqual({ local: 0, session: 0, databases: 0, caches: 0 });

  await page.reload();
  await expect(page.getByText('Shield Gold Health Policy', { exact: true }).filter({ visible: true }).and(page.locator('.doc-name'))).toHaveCount(0);
  await expect(page.locator('.findings')).toHaveCount(0);
});

test('the browser refuses to send data to any other site', async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('http://localhost:4173/');
  expect(await page.evaluate(() => fetch('https://example.com/', { method: 'POST', body: 'policy' }).then(() => 'sent', () => 'blocked'))).toBe('blocked');
  expect(await page.locator('meta[http-equiv=Content-Security-Policy]').getAttribute('content')).toContain("connect-src 'self' https://api.anthropic.com;");
  await page.close();
});

test('shows the promise, the cap and the wait, and opens the clause on the page', async ({ page }) => {
  await upload(page);
  await ask(page, 'Can my father get his cataract operated in the first year?');
  await expect(page.locator('.ledger')).toContainText('₹40,000 per eye');
  await page.locator('.trace .node', { hasText: '6.3(a)' }).click();
  await expect(page.locator('.hl.on').first()).toBeInViewport();
});

test('compares two policies', async ({ page }) => {
  await upload(page);
  await page.getByRole('tab', { name: 'Compare' }).click();
  await page.getByRole('button', { name: 'Budget health policy' }).click({ timeout: 60_000 });
  const baby = page.locator('.versus', { has: page.getByRole('heading', { name: 'Having a baby' }) });
  await expect(baby).toContainText('Maternity limit', { timeout: 60_000 });
  await expect(baby).toContainText('6.1');
  await page.getByLabel('Ask both policies').fill('Is dental treatment covered?');
  await page.getByRole('button', { name: 'Ask both' }).click();
  await expect(page.locator('.versus').first()).toContainText('Dental treatment');
});

test('explains a file it cannot read', async ({ page }) => {
  await page.goto('/');
  await page.locator('.landing input[type=file]').setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.getByRole('alert')).toContainText('not a PDF');
});

const words = ['See what your policy takes back', 'Eighty clauses', '24 give 42 take back', 'We are expecting a baby. What will the policy pay?', 'At most ₹50,000, and nothing for 24 months'];
for (const card of [true, false]) {
  test(`the opening plays as you scroll, ${card ? 'in 3D' : 'in words alone without a graphics card'}`, async ({ page }) => {
    test.slow(card); // The processor draws the 3D here.
    // The site goes by the name of what draws the 3D. Test browsers seldom have a graphics card, so give it one here.
    await page.addInitScript((name) => {
      const { getParameter } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.getParameter = function (what) {
        return what === 0x9246 ? name : getParameter.call(this, what);
      };
    }, card ? 'A graphics card' : 'Google SwiftShader');
    await page.goto('/');
    // A shader that does not compile logs an error, which fails the test.
    if (card) await expect(page.locator('.stage')).toHaveClass(/lit/);
    for (const [act, name] of words.entries()) {
      await page.locator('.stage').evaluate((el: HTMLElement, at) => scrollTo({ top: at * (el.offsetHeight - 1.4 * innerHeight), behavior: 'instant' }), act / 4);
      await expect(page.locator('.stage').getByRole('heading', { name })).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.locator('.act').evaluateAll((acts) => acts.flatMap((el, i) => (getComputedStyle(el).opacity === '0' ? [] : [i])))).toEqual([act]);
    }
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some(({ name }) => name.includes('scene')))).toBe(card);
    await page.getByRole('button', { name: 'Open this answer' }).click();
    await expect(page.locator('.ledger')).toContainText('₹50,000', { timeout: 60_000 });
  });
}

test('the opening is plain text with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.stage')).toHaveClass(/still/);
  for (const name of words) await expect(page.locator('.stage').getByRole('heading', { name })).toBeVisible();
});

test('the keyboard can get back to the top of the home page, and a policy slides over it', async ({ page }) => {
  await page.goto('/');
  // Going backwards from the end, no control may be left under another page or on a part that is turned over.
  await page.getByRole('button', { name: 'Choose a PDF' }).focus();
  for (let i = 0; i < 22; i++) {
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => page.evaluate(() => {
      const el = document.activeElement!;
      const { left, top, width, height } = el.getBoundingClientRect();
      const hit = document.elementFromPoint(left + Math.min(width / 2, 60), top + Math.min(height, innerHeight) / 2);
      return !!hit && (el.contains(hit) || hit.contains(el)) || `${el.outerHTML.slice(0, 80)} is covered`;
    })).toBe(true);
  }
  await page.getByRole('button', { name: 'Clarus, home' }).click();
  // Asked when the slide starts, because a slow machine could miss it on the way.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const slide = start(update);
      const moves = (effect: KeyframeEffect) => effect.pseudoElement === '::view-transition-new(root)' && effect.getKeyframes().some((k) => k.transform);
      Object.assign(window, { slid: slide.ready.then(() => document.getAnimations().some((a) => moves(a.effect as KeyframeEffect))) });
      return slide;
    };
  });
  await page.getByRole('button', { name: 'Health policy', exact: true }).click();
  await page.waitForFunction(() => (window as unknown as { slid?: Promise<boolean> }).slid, null, { timeout: 30_000 });
  await page.getByRole('tab', { name: 'Proof' }).click();
  await page.getByRole('button', { name: 'Clarus, home' }).click();
  await expect(page.getByRole('button', { name: 'Read my policy' })).toBeVisible();
});

test('the menu goes to each page, down and back up', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const menu = page.getByRole('navigation', { name: 'Main' });
  for (const [link, heading] of [['How it works', 'Tested on a policy it had not seen'], ['Claims', 'Check a rejection letter'], ['Questions', 'Clarus keeps nothing about you'], ['Ask', 'Now ask it yourself']]) {
    await menu.getByRole('link', { name: link, exact: true }).click();
    const leaf = page.locator('.leaf', { has: page.getByRole('heading', { name: heading }) });
    await expect.poll(() => leaf.locator('.anchor').evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBe(64);
    await expect(leaf.locator('h2').first()).toBeInViewport({ ratio: 1 });
  }
});

for (const [device, width, height] of [['a laptop', 1280, 800], ['a phone', 390, 844], ['a large monitor', 2560, 1440]] as const) {
  test(`pages turn over to show the next one on ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const turns = await page.locator('.leaf').evaluateAll(async (leaves) => {
      const seen = [];
      for (const leaf of leaves) {
        const before = leaf.previousElementSibling!;
        const end = before.getBoundingClientRect().bottom + scrollY - innerHeight;
        const at = async (part: number) => {
          scrollTo({ top: Math.floor(end + part * innerHeight), behavior: 'instant' });
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          return before.classList.contains('turning');
        };
        const top = () => Math.round(leaf.querySelector('.band')!.getBoundingClientRect().top);
        const corner = () => leaf.contains(document.elementFromPoint(innerWidth - 4, innerHeight * 0.6 - 4));
        const flat = !(await at(0)) && before.contains(document.elementFromPoint(innerWidth - 4, innerHeight - 4));
        // Part way, the corner has gone and the next page can be used where it shows.
        const turning = (await at(0.4)) && corner() && top() === 64;
        await at(1 - 64 / innerHeight);
        const { left, top: y } = leaf.querySelector('h2')!.getBoundingClientRect();
        seen.push({ flat, turning, open: top() === 64 && document.elementFromPoint(left + 5, y + 20)?.tagName });
      }
      return seen;
    });
    expect(turns).toEqual(Array(4).fill({ flat: true, turning: true, open: 'H2' }));
  });
}

test('answers a question and checks a letter straight from the home page', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ask the sample health policy').fill('How much for cataract surgery?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.locator('.ledger')).toContainText('₹40,000 per eye', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Clarus, home' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Claims' }).click();
  await page.getByRole('button', { name: 'Check this sample letter' }).click();
  await expect(page.locator('.ledger')).toContainText('12 months', { timeout: 60_000 });
  await expect(page.locator('.doc-name')).toHaveText('Harbour Essential Health Policy');
});

test('the home page calendar follows the date', async ({ page }) => {
  await page.goto('/');
  const cataract = page.locator('.opens li', { hasText: 'Cataract surgery' });
  await page.getByLabel('First day of your first policy').fill('2020-01-31');
  await expect(cataract).toContainText('Open since');
  await page.getByLabel('First day of your first policy').fill(`${new Date().getFullYear()}-01-01`);
  await expect(cataract).toContainText('Opens');
  await expect(cataract).toContainText(String(new Date().getFullYear() + 2));
});

test('fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto('/');
  await fits();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Questions' }).first().click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Clarus keeps nothing about you' })).toBeInViewport();
  await page.getByRole('button', { name: 'Clarus, home' }).click();
  await page.getByRole('button', { name: 'Health policy', exact: true }).click();
  await ask(page, 'Is a root canal covered?');
  for (const tab of ['Ask', 'Catches', 'Compare', 'Proof']) {
    await page.getByRole('tab', { name: tab }).click();
    await fits();
  }
});

test('with Claude connected, sends only masked text and checks the quotes that come back', async ({ page }) => {
  let body = '';
  await page.route('https://api.anthropic.com/**', (route) => {
    body = route.request().postData() ?? '';
    const answer = {
      verdict: 'covered_with_limits', summary: 'Cataract surgery is capped.', ask: [], letter: '',
      points: [
        { side: 'takes', text: 'You get at most ₹40,000 per eye.', clause: '5.2', quote: 'limited to ₹40,000 per eye' },
        { side: 'takes', text: 'You get at most ₹90,000 per eye.', clause: '5.2', quote: 'limited to ₹90,000 per eye' },
      ],
    };
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { id: 'msg_1', type: 'message', role: 'assistant', model: 'mock', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(answer) }] },
    });
  });
  await upload(page);
  await page.getByRole('button', { name: 'Connect Claude' }).first().click();
  await page.getByLabel('Anthropic API key').fill('not-a-real-key');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await ask(page, 'How much for cataract surgery? My number is 98765 43210');
  await expect(page.getByText('Quote found in the policy')).toHaveCount(1);
  await expect(page.getByText('Quote not found in that clause')).toHaveCount(1);
  expect(body).toContain('[number]');
  expect(body).not.toContain('43210');
  expect(await page.evaluate(() => sessionStorage.length + localStorage.length)).toBe(0);
});
