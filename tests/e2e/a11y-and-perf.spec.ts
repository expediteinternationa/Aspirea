import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const A11Y_ROUTES = [
  '/',
  '/corporate/about-us',
  '/corporate/ethics',
  '/corporate/sustainability',
  '/corporate/safety-performance',
  '/corporate/awards',
  '/corporate/csr',
  '/services',
  '/services/interior-design',
  '/projects',
  '/projects/private-residence',
  '/interior-cost-calculator',
  '/news-room',
  '/careers',
  '/vendor-partner',
  '/contact',
  '/admin',
  '/cmsaspirea',
];

test.describe('Phase 7 & Phase 9: Accessibility (WCAG 2.2 AA) & Performance Audits', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('WCAG 2.2 AA: skip link, single h1, heading hierarchy, form labels, image alt, focus trap & contrast', async ({
    page,
  }) => {
    test.setTimeout(90_000);

    for (const route of A11Y_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 10_000 });

      // Verify Skip to main content works via keyboard on public pages
      if (!route.startsWith('/admin') && !route.startsWith('/cmsaspirea')) {
        const skipLink = page.locator('a.skip-link');
        await expect(skipLink).toHaveAttribute('href', '#main-content');
        await page.keyboard.press('Tab');
        await expect(skipLink).toBeFocused();
      }

      const audit = await page.evaluate(() => {
        const h1Count = document.querySelectorAll('h1').length;

        // Visible heading hierarchy check (no skipped levels like h1 -> h3)
        const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
          .filter((el) => {
            const st = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && (r.width > 0 || r.height > 0);
          })
          .map((el) => Number(el.tagName.slice(1)));

        const skippedTransitions: string[] = [];
        for (let i = 1; i < headings.length; i += 1) {
          if (headings[i] - headings[i - 1] > 1) {
            skippedTransitions.push(`h${headings[i - 1]} -> h${headings[i]}`);
          }
        }

        // Unlabeled visible form controls (excluding hidden/checkbox/radio inside <label>)
        const unlabeledControls: string[] = [];
        const controls = Array.from(document.querySelectorAll('input, select, textarea'));
        for (const ctrl of controls) {
          const el = ctrl as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
          if (el.type === 'hidden') continue;
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const ariaLabel = el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby')?.trim();
          const hasWrappingLabel = Boolean(el.closest('label'));
          const id = el.id;
          const hasExplicitLabel = Boolean(id && document.querySelector(`label[for="${CSS.escape(id)}"]`));
          if (!ariaLabel && !hasWrappingLabel && !hasExplicitLabel) {
            unlabeledControls.push(`${el.tagName}:${el.name || el.id || el.className}`);
          }
        }

        // Visible non-decorative <img> missing alt attribute (exclude intentional aria-hidden duplicates such as marquee loop track)
        const missingAlt = Array.from(document.querySelectorAll('img'))
          .filter((img) => getComputedStyle(img).display !== 'none' && !img.closest('[aria-hidden="true"]'))
          .filter((img) => !img.hasAttribute('alt') || img.getAttribute('alt')?.trim() === '')
          .map((img) => img.getAttribute('src') || 'unknown');

        return { h1Count, skippedTransitions, unlabeledControls, missingAlt };
      });

      expect(audit.h1Count, `Expected exactly 1 <h1> on ${route}`).toBe(1);
      expect(audit.skippedTransitions, `Skipped heading levels on ${route}`).toEqual([]);
      expect(audit.unlabeledControls, `Unlabeled controls on ${route}`).toEqual([]);
      expect(audit.missingAlt, `Missing image alt on ${route}`).toEqual([]);
    }

    // Contrast ratio audit on repaired public WCAG 2.2 AA elements
    await page.goto('/');
    const homeContrast = await page.evaluate(() => {
      function parseRgb(color: string): [number, number, number] {
        const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
      }
      function lum([r, g, b]: [number, number, number]): number {
        const [rs, gs, bs] = [r, g, b].map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
      }
      function ratio(fg: string, bg: string): number {
        const l1 = lum(parseRgb(fg));
        const l2 = lum(parseRgb(bg));
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }

      const eyebrow = document.querySelector('.callout-content .eyebrow');
      const socialSpan = document.querySelector('.social-links span');
      const paginationBtn = document.querySelector('.hero-pagination button');
      const dotRect = paginationBtn?.getBoundingClientRect();

      return {
        calloutEyebrowRatio: eyebrow ? ratio(getComputedStyle(eyebrow).color, '#ffffff') : 0,
        socialSpanRatio: socialSpan ? ratio(getComputedStyle(socialSpan).color, getComputedStyle(socialSpan).backgroundColor) : 0,
        heroDotWidth: dotRect?.width ?? 0,
        heroDotHeight: dotRect?.height ?? 0,
      };
    });

    expect(homeContrast.calloutEyebrowRatio, 'Callout eyebrow contrast >= 4.5').toBeGreaterThanOrEqual(4.5);
    expect(homeContrast.socialSpanRatio, 'Footer social placeholder contrast >= 4.5').toBeGreaterThanOrEqual(4.5);
    expect(homeContrast.heroDotWidth, 'Hero pagination dot width >= 24px (WCAG 2.5.8)').toBeGreaterThanOrEqual(24);
    expect(homeContrast.heroDotHeight, 'Hero pagination dot height >= 24px (WCAG 2.5.8)').toBeGreaterThanOrEqual(24);

    // Consultation modal keyboard focus trap & focus restore
    const letsTalkBtn = page.getByRole('button', { name: /Let’s talk/i });
    await letsTalkBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 16; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
      expect(inside, 'Focus escaped consultation dialog during Tab loop').toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(letsTalkBtn).toBeFocused();

    // Header dropdown closes on Escape
    const corpSummary = page.locator('details.nav-dropdown summary', { hasText: 'Corporate' });
    await corpSummary.click();
    await expect(page.locator('details.nav-dropdown[open]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('details.nav-dropdown[open]')).toHaveCount(0);

    // Safety Dashboard tabs ArrowRight / ArrowLeft keyboard navigation
    await page.goto('/corporate/safety-performance');
    const leadingTab = page.getByRole('tab', { name: /Leading Indicators/i });
    const laggingTab = page.getByRole('tab', { name: /Lagging Indicators/i });
    await leadingTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(laggingTab).toHaveAttribute('aria-selected', 'true');
    await expect(laggingTab).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(leadingTab).toHaveAttribute('aria-selected', 'true');

    // Cost Calculator contrast & semantic fieldsets check
    await page.goto('/interior-cost-calculator');
    const calcContrast = await page.evaluate(() => {
      function parseRgb(color: string): [number, number, number] {
        const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
      }
      function lum([r, g, b]: [number, number, number]): number {
        const [rs, gs, bs] = [r, g, b].map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
      }
      function ratio(fg: string, bg: string): number {
        const l1 = lum(parseRgb(fg));
        const l2 = lum(parseRgb(bg));
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }

      function getOpaqueBg(el: Element | null): string {
        let cur: Element | null = el;
        while (cur) {
          const bg = getComputedStyle(cur).backgroundColor;
          const rgba = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
          if (rgba && (rgba[4] === undefined || Number(rgba[4]) > 0.05)) {
            return bg;
          }
          cur = cur.parentElement;
        }
        return 'rgb(255, 255, 255)';
      }

      const badge = document.querySelector('.calc-badge');
      const todoNum = document.querySelector('.calc-stepbar-item.is-todo b');
      const todoLabel = document.querySelector('.calc-stepbar-item.is-todo span');
      return {
        badgeRatio: badge ? ratio(getComputedStyle(badge).color, getOpaqueBg(badge)) : 0,
        todoNumRatio: todoNum ? ratio(getComputedStyle(todoNum).color, getOpaqueBg(todoNum)) : 0,
        todoLabelRatio: todoLabel ? ratio(getComputedStyle(todoLabel).color, getOpaqueBg(todoLabel)) : 0,
      };
    });
    expect(calcContrast.badgeRatio, 'Most Popular badge contrast >= 4.5').toBeGreaterThanOrEqual(4.5);
    expect(calcContrast.todoNumRatio, 'Calculator todo step number contrast >= 4.5').toBeGreaterThanOrEqual(4.5);
    expect(calcContrast.todoLabelRatio, 'Calculator todo step label contrast >= 4.5').toBeGreaterThanOrEqual(4.5);
  });

  test('prefers-reduced-motion disables hero auto-advance and marquee animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const firstSlideTab = page.locator('.hero-pagination button').first();
    await expect(firstSlideTab).toHaveAttribute('aria-selected', 'true');
    const marqueeAnim = await page.locator('.client-marquee-track').evaluate((el) => getComputedStyle(el).animationName);
    expect(marqueeAnim).toBe('none');

    // Hero slide should remain on slide 0 under reduced-motion preference
    await page.waitForTimeout(1000);
    await expect(firstSlideTab).toHaveAttribute('aria-selected', 'true');
  });

  test('Phase 7 Performance: Core Web Vitals (FCP, LCP, CLS), zero below-the-fold client logo preloads, bundle footprint', async ({
    page,
  }) => {
    const perfRoutes = ['/', '/services', '/interior-cost-calculator', '/projects'];
    const perfReport: Array<{ route: string; dclMs: number; loadMs: number; fcpMs: number; lcpMs: number; cls: number }> = [];

    for (const route of perfRoutes) {
      await page.addInitScript(() => {
        (window as unknown as { __perf: { lcp: number; cls: number } }).__perf = { lcp: 0, cls: 0 };
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              (window as unknown as { __perf: { lcp: number; cls: number } }).__perf.lcp = Math.max(
                (window as unknown as { __perf: { lcp: number; cls: number } }).__perf.lcp,
                entry.startTime,
              );
            }
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const ls = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
              if (!ls.hadRecentInput) {
                (window as unknown as { __perf: { lcp: number; cls: number } }).__perf.cls += ls.value ?? 0;
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        } catch {
          // unsupported observer type
        }
      });

      await page.goto(route, { waitUntil: 'load' });
      await page.waitForTimeout(450);

      const m = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const paint = performance.getEntriesByName('first-contentful-paint')[0];
        const p = (window as unknown as { __perf: { lcp: number; cls: number } }).__perf;
        const clientPreloads = Array.from(document.querySelectorAll('link[rel="preload"][as="image"]'))
          .map((l) => l.getAttribute('href') || '')
          .filter((href) => href.includes('/images/clients/'));
        return {
          dclMs: Math.round(nav?.domContentLoadedEventEnd ?? 0),
          loadMs: Math.round(nav?.loadEventEnd ?? 0),
          fcpMs: Math.round(paint?.startTime ?? 0),
          lcpMs: Math.round(p.lcp),
          cls: Number(p.cls.toFixed(4)),
          clientPreloads,
        };
      });

      perfReport.push({ route, dclMs: m.dclMs, loadMs: m.loadMs, fcpMs: m.fcpMs, lcpMs: m.lcpMs, cls: m.cls });
      expect(m.clientPreloads, `Unexpected eager client logo preload on ${route}`).toEqual([]);
      expect(m.cls, `High CLS (${m.cls}) on ${route}`).toBeLessThanOrEqual(0.1);
      expect(m.fcpMs, `Slow FCP (${m.fcpMs}ms) on ${route}`).toBeLessThan(3500);
    }

    // Verify out/ static export bundle size metrics
    const outDir = join(process.cwd(), 'out');
    let totalBytes = 0;
    let jsBytes = 0;
    let cssBytes = 0;
    if (existsSync(outDir)) {
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else {
            const size = statSync(full).size;
            totalBytes += size;
            if (entry.name.endsWith('.js')) jsBytes += size;
            if (entry.name.endsWith('.css')) cssBytes += size;
          }
        }
      };
      walk(outDir);
    }

    console.log('[PERF METRICS]', JSON.stringify({ perfReport, outBundle: { totalBytes, jsBytes, cssBytes } }));
    expect(cssBytes).toBeLessThan(200_000);
  });
});
