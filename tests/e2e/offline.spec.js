import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILE = resolve('dist/AttainmentDashboard.html');
const URL = pathToFileURL(FILE).href;

test.beforeAll(() => {
  if (!existsSync(FILE)) throw new Error('Run "npm run build" first (npm run test:e2e does this).');
});

test('opens from disk with no network requests, errors or storage', async ({ page }) => {
  const external = [];
  const errors = [];
  page.on('request', (req) => { if (!req.url().startsWith('file:')) external.push(req.url()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

  await page.goto(URL);
  await expect(page.getByRole('heading', { name: 'Attainment Tracker Dashboard' })).toBeVisible();
  await expect(page.getByTestId('privacy-notice')).toContainText('stays on this device');

  expect(external).toEqual([]);
  expect(errors).toEqual([]);

  const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
  expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
});

test('is a single self-contained file', async ({ page }) => {
  await page.goto(URL);
  const refs = await page.evaluate(() => [
    ...[...document.querySelectorAll('script[src]')].map((e) => e.src),
    ...[...document.querySelectorAll('link[href]')].map((e) => e.href),
    ...[...document.querySelectorAll('img[src]')].map((e) => e.src).filter((s) => !s.startsWith('data:')),
  ]);
  expect(refs).toEqual([]);
});

test('Content-Security-Policy blocks outgoing network requests', async ({ page }) => {
  await page.goto(URL);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("default-src 'none'");

  // Chromium reports a CSP-blocked request as a request that fails with "csp".
  const responses = [];
  const failures = [];
  page.on('response', (res) => { if (!res.url().startsWith('file:')) responses.push(res.url()); });
  page.on('requestfailed', (req) => failures.push(req.failure()?.errorText));

  const result = await page.evaluate(async () => {
    const out = {};
    const violations = [];
    document.addEventListener('securitypolicyviolation', (e) => violations.push(e.effectiveDirective));
    try { await fetch('https://example.com/collect'); out.fetch = 'sent'; } catch { out.fetch = 'blocked'; }
    try {
      await new Promise((ok, fail) => {
        const x = new XMLHttpRequest();
        x.open('POST', 'https://example.com/collect');
        x.onload = ok; x.onerror = fail; x.send('data');
      });
      out.xhr = 'sent';
    } catch { out.xhr = 'blocked'; }
    // sendBeacon returns true even when CSP then blocks it, so check the violation instead.
    navigator.sendBeacon('https://example.com/collect', 'data');
    const img = new Image();
    out.image = await new Promise((r) => { img.onload = () => r('loaded'); img.onerror = () => r('blocked'); img.src = 'https://example.com/pixel.png'; });
    await new Promise((r) => setTimeout(r, 200));
    out.violations = [...new Set(violations)].sort();
    return out;
  });

  expect(result).toEqual({ fetch: 'blocked', xhr: 'blocked', image: 'blocked', violations: ['connect-src', 'img-src'] });
  expect(responses).toEqual([]);
  expect(failures.every((f) => f === 'csp')).toBe(true);
});
