import { expect, test } from '@playwright/test';

const MOBILE_ROUTES = [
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

test.describe('Mobile & Android Viewport Responsiveness & Compactness', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Every route has zero horizontal overflow on 390px Android viewport', async ({ page }) => {
    for (const route of MOBILE_ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('domcontentloaded');
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflow, `Horizontal overflow detected on ${route}`).toBeLessThanOrEqual(1);
    }
  });

  test('Mobile hamburger navigation, dropdowns, and consultation modal work cleanly', async ({ page }) => {
    await page.goto('/');
    const toggle = page.getByRole('button', { name: /Open navigation/i });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.locator('#site-nav')).toHaveClass(/is-open/);

    // Expand Corporate dropdown and click Safety
    await page.locator('#site-nav summary', { hasText: 'Corporate' }).click();
    await page.locator('#site-nav a', { hasText: 'Safety' }).click();
    await expect(page).toHaveURL(/\/corporate\/safety-performance/);

    // On mobile Safety Dashboard, only the active panel is displayed at once (compact UX!)
    const leadingPanel = page.locator('.safety-panel').nth(0);
    const laggingPanel = page.locator('.safety-panel').nth(1);
    await expect(leadingPanel).toBeVisible();
    await expect(laggingPanel).toBeHidden();

    // Switching tab on mobile reveals Lagging and hides Leading
    await page.getByRole('tab', { name: /Lagging Indicators/i }).click();
    await expect(laggingPanel).toBeVisible();
    await expect(leadingPanel).toBeHidden();
  });

  test('Mobile Cost Calculator sticky summary bar & News Room compact expand toggles', async ({ page }) => {
    await page.goto('/interior-cost-calculator');
    const stickyBar = page.locator('.calc-mobile-sticky');
    await expect(stickyBar).toBeVisible();
    await expect(stickyBar).toContainText('₹');

    const blogsLoaded = page.waitForResponse((r) => r.url().includes('/api/public/blogs')).catch(() => null);
    await page.goto('/news-room');
    await blogsLoaded;
    const targetCard = page.locator('#post-everyday');
    await expect(targetCard).toBeVisible();
    // Discussion is collapsed by default on News Room so page isn't overly lengthy
    await expect(targetCard.locator('.discussion')).toHaveCount(0);
    await targetCard.getByRole('button', { name: /Discussion \(/i }).click();
    await expect(targetCard.locator('.discussion')).toBeVisible();
  });

  test('Small Android 360px width preserves clean layout without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const route of ['/', '/corporate/about-us', '/corporate/ethics', '/interior-cost-calculator', '/contact']) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `Overflow at 360px on ${route}`).toBeLessThanOrEqual(1);
    }
  });
});
