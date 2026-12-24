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

test('home page graphics appear on the way down, and the keyboard can get back to the top', async ({ page }) => {
  await page.goto('/');
  const graphics = page.locator('.play');
  await expect(graphics).toHaveCount(3);
  for (const graphic of await graphics.all()) {
    await graphic.scrollIntoViewIfNeeded();
    await expect(graphic).toHaveClass(/seen/);
  }
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.getByRole('button', { name: 'Read my policy' }).focus();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole('button', { name: 'Health policy', exact: true }).click();
  await page.waitForFunction(() => getComputedStyle(document.documentElement, '::view-transition-new(root)').transform !== 'none', null, { timeout: 5000 });
  await page.getByRole('tab', { name: 'Proof' }).click();
  await page.getByRole('button', { name: 'Clarus, home' }).click();
  await expect(page.getByRole('button', { name: 'Read my policy' })).toBeVisible();
});

test('one scroll or key press slides exactly one section', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const at = () => page.evaluate(() => scrollY);
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 60); // the trackpad's tail
  await expect.poll(at).toBe(800);
  await page.waitForTimeout(300);
  expect(await at()).toBe(800);
  await page.keyboard.press('PageDown');
  await expect.poll(at).toBe(1600);
  await page.mouse.wheel(0, -100);
  await expect.poll(at).toBe(800);
  await page.keyboard.press('ArrowUp');
  await expect.poll(at).toBe(0);
});

test('fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto('/');
  await fits();
  expect((await page.locator('.form').boundingBox())!.width).toBeGreaterThan(300);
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
