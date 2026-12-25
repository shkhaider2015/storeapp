import { type Browser, expect, type Page, test } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { setThemeCookie, type ThemeMode } from './support';

/**
 * Phase 4 "done when": no style flicker on SSR in light/dark/RTL. The server's HTML alone
 * (JavaScript off, like the first paint) must look the same as the page after hydration,
 * so nothing (theme, direction, fonts, Ant Design styles) changes once scripts run.
 */
const PAGES = [
  { name: 'store home', path: '' },
  { name: 'admin sign-in', path: '/admin/login' },
] as const;
const THEMES: ThemeMode[] = ['light', 'dark'];
const LOCALES = [
  { locale: 'en', dir: 'ltr' },
  { locale: 'ur', dir: 'rtl' },
] as const;

/** Share of pixels allowed to differ (anti-aliasing, caret); a flicker changes far more. */
const MAX_DIFF_RATIO = 0.002;

async function render(
  browser: Browser,
  baseURL: string,
  url: string,
  mode: ThemeMode,
  javaScriptEnabled: boolean,
): Promise<{ png: PNG; page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    javaScriptEnabled,
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });
  await setThemeCookie(context, baseURL, mode);
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  // Fonts are self-hosted by next/font; wait until they are in use.
  if (javaScriptEnabled) await page.evaluate(() => document.fonts.ready);
  const png = PNG.sync.read(
    await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' }),
  );
  return { png, page, close: () => context.close() };
}

for (const { name, path } of PAGES) {
  for (const { locale, dir } of LOCALES) {
    for (const mode of THEMES) {
      test(`${name} · ${locale} · ${mode}: server render matches the hydrated page`, async ({
        browser,
        baseURL,
      }) => {
        const url = `/${locale}${path}`;
        const server = await render(browser, baseURL!, url, mode, false);
        const html = server.page.locator('html');
        await expect(html).toHaveAttribute('lang', locale);
        await expect(html).toHaveAttribute('dir', dir);
        await expect(html).toHaveAttribute('data-theme', mode);

        const hydrated = await render(browser, baseURL!, url, mode, true);
        await expect(hydrated.page.locator('html')).toHaveAttribute('data-theme', mode);

        const a = server.png;
        const b = hydrated.png;
        expect({ width: b.width, height: b.height }, 'page size changed after hydration').toEqual({
          width: a.width,
          height: a.height,
        });
        const diff = new PNG({ width: a.width, height: a.height });
        const changed = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
          threshold: 0.1,
        });
        const ratio = changed / (a.width * a.height);
        if (ratio > MAX_DIFF_RATIO) {
          await test
            .info()
            .attach('server.png', { body: PNG.sync.write(a), contentType: 'image/png' });
          await test
            .info()
            .attach('hydrated.png', { body: PNG.sync.write(b), contentType: 'image/png' });
          await test
            .info()
            .attach('diff.png', { body: PNG.sync.write(diff), contentType: 'image/png' });
        }
        expect(
          ratio,
          `${(ratio * 100).toFixed(3)}% of pixels changed after hydration`,
        ).toBeLessThanOrEqual(MAX_DIFF_RATIO);

        await server.close();
        await hydrated.close();
      });
    }
  }
}
