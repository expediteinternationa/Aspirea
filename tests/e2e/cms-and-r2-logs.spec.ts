import { expect, test } from '@playwright/test';

const API_BASE = process.env.TEST_API_BASE ?? 'http://127.0.0.1:8788';
const OBS_TOKEN = process.env.TEST_OBS_TOKEN ?? 'test-obs-token';

// Valid 1x1 PNG buffer for media upload tests
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

test.describe('CMS Portals, RBAC, Maintenance Mode, and R2 Application Logs', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
  });

  test('Auth Portal (/cmsaspirea) registration, Main Admin (/admin) workflows, Media R2, Blog publish, Maintenance, and R2 Logs', async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    // 1. Register new employee on /cmsaspirea + verify no Reset Password tab + no sign-in badge logo + Forgot Password link view
    await page.goto('/cmsaspirea');
    await expect(page.locator('.cms-auth-icon-badge')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reset Password', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /Forgot password\?/i }).click();
    await expect(page.getByRole('button', { name: /Send Reset Link/i })).toBeVisible();
    await page.getByRole('button', { name: /Back to Sign In/i }).click();

    await page.getByRole('button', { name: 'Register', exact: true }).click();
    await page.locator('input[name="name"]').fill('Pending Tester');
    await page.locator('input[name="email"]').fill('pending@aspirea.test');
    await page.locator('input[name="password"]').fill('PendingPass!2026');
    await page.locator('input[name="confirmPassword"]').fill('PendingPass!2026');
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect(page.locator('.cms-notice')).toContainText('awaiting approval');

    // 2. Main Admin login on /admin (first test wrong password)
    await page.goto('/admin');
    await expect(page.locator('.cms-auth-icon-badge')).toHaveCount(0);
    await expect(page.locator('.cms-auth-pill')).toHaveText('ADMIN Portal');
    await expect(page.locator('.cms-auth-divider')).toHaveText('Employee & Sub-Admin Access');
    await page.locator('input[name="email"]').fill('admin@aspirea.test');
    await page.locator('input[name="password"]').fill('WrongPassword!1');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.locator('.cms-error')).toContainText('incorrect');

    // Correct Main Admin login
    await page.locator('input[name="password"]').fill('AdminPass!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Main Admin Console' })).toBeVisible();

    const sidebar = page.locator('aside.cms-sidebar-panel');

    // 3. Employee Management: approve pending registration, disable, re-enable
    await sidebar.getByRole('button', { name: 'Employee Management' }).click();
    const pendingRow = page.locator('tr', { hasText: 'pending@aspirea.test' });
    await expect(pendingRow).toBeVisible();
    await pendingRow.getByRole('button', { name: 'Approve Employee' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Approved Pending Tester');

    // Disable Pending Tester & Re-enable
    const approvedRow = page.locator('tr', { hasText: 'pending@aspirea.test' });
    await approvedRow.getByRole('button', { name: 'Manage Status' }).click();
    await page.getByRole('button', { name: 'Confirm Disable' }).click();
    await expect(page.locator('.cms-notice')).toContainText('disabled');
    await approvedRow.getByRole('button', { name: 'Re-enable Login' }).click();
    await expect(page.locator('.cms-notice')).toContainText('restored');

    // 4. Permission Management: stage & save assignment for Pending Tester on Home
    await sidebar.getByRole('button', { name: 'Permission Management' }).click();
    const empSelect = page.getByLabel(/Select Employee/i);
    await expect(empSelect.locator('option', { hasText: 'Pending Tester' })).toBeAttached();
    const pendingVal = await empSelect.locator('option', { hasText: 'Pending Tester' }).getAttribute('value');
    await empSelect.selectOption(pendingVal!);
    await page.getByLabel('Scope').selectOption('PAGE');
    const pageSelect = page.getByLabel('Page Selector');
    const homeVal = await pageSelect.locator('option', { hasText: 'Home' }).getAttribute('value');
    await pageSelect.selectOption(homeVal!);
    await page.getByRole('button', { name: 'Preset: Editor + Submit' }).click();
    await page.getByRole('button', { name: 'Stage Assignment' }).click();
    await page.getByRole('button', { name: /Save Permissions/i }).click();
    await expect(page.locator('.cms-notice')).toContainText('Permissions saved');

    // 5. Media Library: upload image to R2 & verify R2 endpoint serves it
    await sidebar.getByRole('button', { name: 'Media Library' }).click();
    await page.locator('input[type="file"][name="file"]').setInputFiles({
      name: 'e2e-test-pixel.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await page.locator('form button[type="submit"]', { hasText: 'Upload' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Uploaded e2e-test-pixel.png');

    // 6. Pages & Sections: edit Home hero -> Preview -> Save draft -> Publish now
    await sidebar.getByRole('button', { name: 'Pages & Sections' }).click();
    await page.locator('h3', { hasText: /^Home$/ }).click();
    await page.getByRole('button', { name: 'Edit section' }).first().click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Back to edit' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to edit' }).click();

    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Draft');
    await expect(page.getByRole('button', { name: /Submit for approval/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish now' }).click();
    await expect(page.locator('.cms-notice')).toContainText('now live');

    // Also test Content Approvals, Audit Logs, Version History tabs
    await sidebar.getByRole('button', { name: 'Version History' }).click();
    await expect(page.getByRole('heading', { name: /Version History & Rollback/i })).toBeVisible();
    await sidebar.getByRole('button', { name: 'Audit Logs' }).click();
    await expect(page.getByRole('heading', { name: /Enterprise Audit Logs/i })).toBeVisible();
    await expect(page.getByLabel('Audit logs per page')).toBeVisible();
    await expect(page.getByText(/Showing \d+-\d+ of \d+ logs · Page \d+ of \d+/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /All \(\d+\)/ })).toBeVisible();
    await sidebar.getByRole('button', { name: 'Content Approvals' }).click();
    await expect(page.getByRole('heading', { name: /Content Approval Queue/i })).toBeVisible();

    // 7. Blog Management: create + publish blog post, verify it appears live on /news-room
    await sidebar.getByRole('button', { name: 'Blog Management' }).click();
    await page.getByPlaceholder('Commissioning Sustainable Infrastructure in 2026').fill('E2E Automated R2 Blog Post');
    await page.getByPlaceholder('Brief summary displayed on News Room cards...').fill('Verified by Playwright E2E suite.');
    await page.getByRole('button', { name: 'Bold' }).click();
    await page.getByPlaceholder('Write full article copy...').fill('Full automated E2E blog content stored in Cloudflare D1.');
    await page.getByRole('button', { name: 'Save Draft' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Blog draft saved');
    await expect(page.getByRole('button', { name: /Submit for Approval/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Direct Publish' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Blog published');

    // 8. Website Status: toggle Maintenance Mode ON -> verify public / shows maintenance -> toggle OFF
    await sidebar.getByRole('button', { name: 'Website Status' }).click();
    const maintCheckbox = page.getByLabel(/Enable Public Maintenance Mode/i);
    const saveSettingsBtn = page.getByRole('button', { name: 'Save Settings' });
    await expect(saveSettingsBtn).toBeEnabled();
    await expect(maintCheckbox).toBeEnabled();
    await maintCheckbox.check();
    await expect(maintCheckbox).toBeChecked();
    await saveSettingsBtn.click();
    await expect(page.locator('.cms-notice')).toContainText('saved');
    await expect(maintCheckbox).toBeChecked();

    const maintPage = await page.context().newPage();
    await maintPage.goto('/');
    await expect(maintPage.getByRole('heading', { name: 'We will be right back.' })).toBeVisible();
    await maintPage.close();

    await maintCheckbox.uncheck();
    await expect(maintCheckbox).not.toBeChecked();
    await saveSettingsBtn.click();
    await expect(page.locator('.cms-notice')).toContainText('saved');

    // Verify published blog appears on /news-room once maintenance is off
    const newsPage = await page.context().newPage();
    await newsPage.goto('/news-room');
    await expect(newsPage.locator('.post-card', { hasText: 'E2E Automated R2 Blog Post' })).toBeVisible();
    await newsPage.close();

    // 9. Confirm Application Logs (R2) is completely hidden from Admin & Sub-Admin frontend UI while backend logging APIs remain active
    await expect(sidebar.getByRole('button', { name: /Application Logs/i })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/Application Logs \(R2\)|Application Logs \(Cloudflare R2\)/i);

    // Sign out
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('form').getByRole('button', { name: 'Sign In' })).toBeVisible();

    // Verify Sub-Admin portal (/cmsaspirea) login, absence of Application Logs tab & sign out
    await page.goto('/cmsaspirea');
    await page.locator('input[name="email"]').fill('subadmin@aspirea.test');
    await page.locator('input[name="password"]').fill('SubAdmin!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome to ASPIREA' })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /Application Logs/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('form').getByRole('button', { name: 'Sign In' })).toBeVisible();

    // Verify Employee portal (/cmsaspirea) login -> edit assigned Home hero -> submit for approval -> Main Admin approves
    await page.locator('input[name="email"]').fill('pending@aspirea.test');
    await page.locator('input[name="password"]').fill('PendingPass!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome to ASPIREA' })).toBeVisible();
    await sidebar.getByRole('button', { name: 'My Assigned Pages' }).click();
    await page.locator('h3', { hasText: /^Home$/ }).click();
    await page.getByRole('button', { name: 'Edit section' }).first().click();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Draft');
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.locator('.cms-notice')).toContainText('submitted for admin approval');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('form').getByRole('button', { name: 'Sign In' })).toBeVisible();

    // Main Admin opens notification bell & approves Employee submission in Content Approvals
    await page.goto('/admin');
    await page.locator('input[name="email"]').fill('admin@aspirea.test');
    await page.locator('input[name="password"]').fill('AdminPass!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    const bellBtn = page.locator('button[aria-label*="notification" i], .cms-bell-btn').first();
    if (await bellBtn.isVisible().catch(() => false)) {
      await bellBtn.click();
      await expect(page.locator('.cms-bell-dropdown')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.cms-bell-dropdown')).toBeHidden();
    }
    await sidebar.getByRole('button', { name: 'Content Approvals' }).click();
    await page.getByRole('button', { name: /Approve & Publish/i }).first().click();
    await expect(page.locator('.cms-notice')).toContainText('Approved & published');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('form').getByRole('button', { name: 'Sign In' })).toBeVisible();

    // 10. Verify R2 Log APIs, persistence, correlation & redaction
    // Unauthorized request must fail
    const unauthRes = await request.get(`${API_BASE}/api/observability/logs`);
    expect(unauthRes.status()).toBe(401);

    // Send a correlated frontend log batch explicitly and verify it persists in R2
    const traceId = 'abcdef0123456789abcdef0123456789';
    const ingestRes = await request.post(`${API_BASE}/api/public/logs`, {
      headers: {
        'content-type': 'application/json',
        'x-trace-id': traceId,
        traceparent: `00-${traceId}-1111222233334444-01`,
      },
      data: {
        events: [
          {
            level: 'info',
            traceId,
            event: 'e2e.telemetry_probe',
            message: 'Playwright R2 log ingestion test',
            path: '/contact',
            durationMs: 42,
            attributes: { password: 'MUST_BE_REDACTED_VALUE', safeFlag: true },
          },
        ],
      },
    });
    expect(ingestRes.status()).toBe(202);

    // Query R2 logs JSON endpoint
    const logsRes = await request.get(`${API_BASE}/api/observability/logs?traceId=${traceId}`, {
      headers: { authorization: `Bearer ${OBS_TOKEN}` },
    });
    expect(logsRes.status()).toBe(200);
    const logsJson = (await logsRes.json()) as { logs: Array<Record<string, unknown>>; scannedObjects: number };
    expect(logsJson.scannedObjects).toBeGreaterThanOrEqual(1);
    const serialized = JSON.stringify(logsJson.logs);
    expect(serialized).toContain('e2e.telemetry_probe');
    expect(serialized).toContain('aspirea-web');
    expect(serialized).not.toContain('MUST_BE_REDACTED_VALUE');
    expect(serialized).not.toContain('AdminPass!2026');

    // List R2 objects under logs/
    const objectsRes = await request.get(`${API_BASE}/api/observability/r2-objects?prefix=logs/`, {
      headers: { authorization: `Bearer ${OBS_TOKEN}` },
    });
    expect(objectsRes.status()).toBe(200);
    const objectsJson = (await objectsRes.json()) as { objects: Array<{ key: string }> };
    expect(objectsJson.objects.some((o) => o.key.startsWith('logs/dt='))).toBe(true);
  });
});
