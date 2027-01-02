import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'small-mobile-320', width: 320, height: 640 },
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'large-mobile-430', width: 430, height: 932 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'large-monitor-1920', width: 1920, height: 1080 },
] as const;

const MATRIX_ROUTES = [
  '/',
  '/corporate/about-us',
  '/corporate/safety-performance',
  '/interior-cost-calculator',
  '/projects',
  '/news-room',
  '/contact',
  '/admin',
];

test.describe('Phase 5: Cross-Viewport Responsive Audit (320px - 1920px)', () => {
  for (const vp of VIEWPORTS) {
    test(`Viewport ${vp.width}x${vp.height} (${vp.name}): zero horizontal overflow, zero pageerror/5xx, valid images`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const pageErrors: string[] = [];
      const serverFailures: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(`${page.url()}: ${err.message}`));
      page.on('response', (res) => {
        if (res.status() >= 500) {
          serverFailures.push(`${res.status()} ${res.url()}`);
        }
      });

      for (const route of MATRIX_ROUTES) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(120);

        const metrics = await page.evaluate(() => {
          const overflow = document.documentElement.scrollWidth - window.innerWidth;
          const bodyStyle = getComputedStyle(document.body);
          const bodyFontPx = Number.parseFloat(bodyStyle.fontSize || '16');
          const brokenImgs = Array.from(document.querySelectorAll('img'))
            .filter((img) => {
              const rect = img.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0 && getComputedStyle(img).display !== 'none';
            })
            .filter((img) => img.complete && img.naturalWidth === 0)
            .map((img) => img.getAttribute('src') || img.alt || 'unknown');
          return { overflow, bodyFontPx, brokenImgs };
        });

        expect(metrics.overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBeLessThanOrEqual(1);
        expect(metrics.brokenImgs, `Broken visible images on ${route} at ${vp.width}px`).toEqual([]);
        expect(metrics.bodyFontPx, `Unreadable body font on ${route} at ${vp.width}px`).toBeGreaterThanOrEqual(12);
      }

      // Breakpoint-specific layout assertions
      if (vp.width === 768) {
        await page.goto('/');
        const navToggle = page.getByRole('button', { name: /Open navigation/i });
        const toggleBox = await navToggle.boundingBox();
        expect(toggleBox?.height ?? 0, 'Tablet nav toggle must be tappable').toBeGreaterThanOrEqual(32);
        await navToggle.click();
        const headerCtaHeight = await page.locator('#site-nav').getByRole('button', { name: /Let’s talk/i }).boundingBox();
        expect(headerCtaHeight?.height ?? 0, 'Tablet drawer header CTA must be tappable').toBeGreaterThanOrEqual(32);
        await page.getByRole('button', { name: /(Open|Close) navigation/i }).click();

        await page.goto('/interior-cost-calculator');
        const stepCols = await page.locator('.calc-steps ol').evaluate((el) => {
          return getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
        });
        expect(stepCols, 'Tablet calc-steps must wrap to 3 columns, not squeeze 6').toBeLessThanOrEqual(3);
      }

      if (vp.width <= 430) {
        await page.goto('/interior-cost-calculator');
        const roomCols = await page.locator('.calc-room-grid').evaluate((el) => {
          return getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
        });
        expect(roomCols, `Mobile (${vp.width}px) calc-room-grid should use 2 columns`).toBe(2);
      }

      if (vp.width === 320) {
        await page.goto('/');
        const hlCols = await page.locator('.highlights').evaluate((el) => {
          return getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
        });
        expect(hlCols, '320px highlights must stack to 1 column').toBe(1);
      }

      expect(pageErrors, `Runtime JS errors at ${vp.width}px`).toEqual([]);
      expect(serverFailures, `HTTP 5xx errors at ${vp.width}px`).toEqual([]);
    });
  }

  test('Mobile (390px) & Tablet (768px) CMS Admin Workspace & Blog Manager stack cleanly without overflow', async ({
    page,
  }) => {
    for (const width of [390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/admin');
      const signInBtn = page.locator('form').getByRole('button', { name: 'Sign In' });
      const consoleHeading = page.getByRole('heading', { name: 'Main Admin Console' });
      await expect(signInBtn.or(consoleHeading)).toBeVisible();
      if (await signInBtn.isVisible()) {
        await page.locator('input[name="email"]').fill('admin@aspirea.test');
        await page.locator('input[name="password"]').fill('AdminPass!2026');
        await signInBtn.click();
        await expect(consoleHeading).toBeVisible();
      }

      // Open section editor on mobile/tablet and verify zero horizontal overflow & 1-col stacking
      await page.locator('aside.cms-sidebar-panel').getByRole('button', { name: 'Pages & Sections' }).click();
      await page.locator('h3', { hasText: /^Home$/ }).click();
      await page.getByRole('button', { name: 'Edit section' }).first().click();
      const cmsMetrics = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const editorGrid = document.querySelector('.cms-workspace-editor-grid');
        const cols = editorGrid ? getComputedStyle(editorGrid).gridTemplateColumns.split(' ').filter(Boolean).length : 1;
        return { overflow, cols };
      });
      expect(cmsMetrics.overflow, `CMS editor overflow at ${width}px`).toBeLessThanOrEqual(1);
      expect(cmsMetrics.cols, `CMS editor must stack to 1 col at ${width}px`).toBe(1);

      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page.locator('form').getByRole('button', { name: 'Sign In' })).toBeVisible();
    }
  });
});
