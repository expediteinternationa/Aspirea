import { expect, test } from '@playwright/test';

const ADMIN_TABS = [
  'Dashboard',
  'Website Management',
  'Pages & Sections',
  'Blog Management',
  'My Drafts',
  'Media Library',
  'Content Approvals',
  'Registration Approvals',
  'All Enquiries',
  'Employee Management',
  'Sub-Admin Management',
  'Permission Management',
  'Website Status',
  'Version History',
  'Audit Logs',
  'My Activity',
  'System Settings',
] as const;

const EMPLOYEE_TABS = [
  'Dashboard',
  'Approval Status',
  'Assigned Enquiries',
  'Profile Settings',
] as const;

async function verifyTabs(page: import('@playwright/test').Page, tabs: readonly string[]) {
  await page.waitForTimeout(1500);
  const content = page.locator('.cms-enterprise-layout > div:last-child');
  for (const label of tabs) {
    const button = page.getByRole('complementary', { name: 'CMS Navigation' }).getByRole('button', { name: label, exact: true });
    await expect(button).toBeVisible();
    await button.click();
    await expect(button).toHaveAttribute('aria-current', 'page');
    await expect(content).not.toContainText(/Loading (CMS|workspace|posts|panels)/i);
    await expect(content).not.toBeEmpty();
  }
}

test.describe('Dashboard sidebar navigation', () => {
  test('Admin sidebar tabs render immediately', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('input[name="email"]').fill('admin@aspirea.test');
    await page.locator('input[name="password"]').fill('AdminPass!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Main Admin Console' })).toBeVisible();
    await verifyTabs(page, ADMIN_TABS);
  });

  test('Employee sidebar tabs render immediately', async ({ page }) => {
    await page.goto('/cmsaspirea');
    await page.locator('input[name="email"]').fill('employee@aspirea.test');
    await page.locator('input[name="password"]').fill('Employee!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome to ASPIREA' })).toBeVisible();
    await verifyTabs(page, EMPLOYEE_TABS);
  });
});
