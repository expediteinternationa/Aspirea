import { expect, request as playwrightRequest, test } from '@playwright/test';

const API_BASE = process.env.TEST_API_BASE ?? 'http://127.0.0.1:8788';

async function apiLogin(email: string, password: string) {
  const ctx = await playwrightRequest.newContext({ baseURL: API_BASE });
  const res = await ctx.post('/api/auth/login', { data: { email, password } });
  const json = (await res.json()) as {
    csrfToken?: string;
    user?: { id: string; name: string; role: string; isGenericAdmin?: boolean };
    permissions?: Record<string, unknown>;
    error?: string;
  };
  return { status: res.status(), ctx, csrf: json.csrfToken ?? '', user: json.user, permissions: json.permissions, raw: json };
}

test.describe('Complete Admin Dashboard Enhancement (Scenarios 1-30)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
  });

  test('A & G: Role registration, approval hierarchy, concurrent guard, Generic Admin protection & RBAC enforcement', async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    // 1. Register Employee, Sub-Admin, and Admin via UI form with REGISTER AS & Username
    await page.goto('/cmsaspirea');
    await page.getByRole('button', { name: 'Register', exact: true }).click();
    await expect(page.getByRole('radiogroup', { name: 'REGISTER AS' })).toBeVisible();
    // Ensure Generic Admin is NEVER exposed on public registration
    await expect(page.getByRole('radio', { name: /Generic Admin/i })).toHaveCount(0);

    // Register Employee via UI
    await page.locator('input[name="name"]').fill('Alice Employee');
    await page.locator('input[name="username"]').fill('alice_emp_e2e');
    await page.locator('input[name="email"]').fill('alice.emp@aspirea.test');
    await page.getByRole('radio', { name: 'Employee', exact: true }).check();
    await page.locator('input[name="password"]').fill('AlicePass!2026');
    await page.locator('input[name="confirmPassword"]').fill('AlicePass!2026');
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect(page.locator('.cms-notice')).toContainText('Employee');
    await expect(page.locator('.cms-notice')).toContainText('awaiting approval');

    // Register Sub-Admin and Admin via API (also verifies scenario M.12 public generic admin protection)
    const regSub = await request.post(`${API_BASE}/api/auth/register`, {
      data: {
        name: 'Bob SubAdmin',
        username: 'bob_sub_e2e',
        email: 'bob.sub@aspirea.test',
        password: 'BobPass!2026',
        confirmPassword: 'BobPass!2026',
        requestedRole: 'SUB_ADMIN',
        isGenericAdmin: true,
      },
    });
    expect(regSub.status()).toBe(201);

    const regAdmin1 = await request.post(`${API_BASE}/api/auth/register`, {
      data: {
        name: 'Carol RegAdmin',
        username: 'carol_admin_e2e',
        email: 'carol.admin@aspirea.test',
        password: 'CarolPass!2026',
        confirmPassword: 'CarolPass!2026',
        requestedRole: 'ADMIN',
      },
    });
    expect(regAdmin1.status()).toBe(201);
    const { registrationId: regAdmin1Id } = (await regAdmin1.json()) as { registrationId: string };

    const regAdmin2 = await request.post(`${API_BASE}/api/auth/register`, {
      data: {
        name: 'Dave RegAdminTwo',
        username: 'dave_admin_e2e',
        email: 'dave.admin@aspirea.test',
        password: 'DavePass!2026',
        confirmPassword: 'DavePass!2026',
        requestedRole: 'ADMIN',
      },
    });
    expect(regAdmin2.status()).toBe(201);
    const { registrationId: regAdmin2Id } = (await regAdmin2.json()) as { registrationId: string };

    // M.9 Unapproved users cannot access the dashboard
    const unapprovedLogin = await apiLogin('alice.emp@aspirea.test', 'AlicePass!2026');
    expect(unapprovedLogin.status).toBe(403);
    expect(unapprovedLogin.raw.error).toMatch(/pending approval/i);
    await unapprovedLogin.ctx.dispose();

    const genericAdmin = await apiLogin('admin@aspirea.test', 'AdminPass!2026');
    const subAdmin = await apiLogin('subadmin@aspirea.test', 'SubAdmin!2026');
    const employee = await apiLogin('employee@aspirea.test', 'Employee!2026');

    try {
      // M.8 Employee cannot access registrations or approve anyone (403)
      expect((await employee.ctx.get('/api/admin/registrations')).status()).toBe(403);
      expect(
        (
          await employee.ctx.post(`/api/admin/registrations/${regAdmin1Id}/approve`, {
            headers: { 'x-csrf-token': employee.csrf },
            data: {},
          })
        ).status(),
      ).toBe(403);

      // Find all registration IDs
      const adminRegsRes = await genericAdmin.ctx.get('/api/admin/registrations?status=PENDING');
      expect(adminRegsRes.status()).toBe(200);
      const adminRegs = ((await adminRegsRes.json()) as { registrations: Array<{ id: string; userEmail: string; requestedRole: string }> }).registrations;
      const aliceReg = adminRegs.find((r) => r.userEmail === 'alice.emp@aspirea.test');
      const bobReg = adminRegs.find((r) => r.userEmail === 'bob.sub@aspirea.test');
      expect(aliceReg).toBeTruthy();
      expect(bobReg).toBeTruthy();

      // M.1-M.3 Check Sub-Admin sees Employee registration (Alice), NOT Sub-Admin (Bob) or Admin (Carol/Dave)
      const subRegsRes = await subAdmin.ctx.get('/api/admin/registrations?status=PENDING');
      expect(subRegsRes.status()).toBe(200);
      const subRegs = ((await subRegsRes.json()) as { registrations: Array<{ id: string; userEmail: string }> }).registrations;
      expect(subRegs.some((r) => r.userEmail === 'alice.emp@aspirea.test')).toBe(true);
      expect(subRegs.some((r) => r.userEmail === 'bob.sub@aspirea.test')).toBe(false);
      expect(subRegs.some((r) => r.userEmail === 'carol.admin@aspirea.test')).toBe(false);

      // M.5 & M.6 Sub-Admin CANNOT approve Admin or Sub-Admin registrations (403)
      expect(
        (
          await subAdmin.ctx.post(`/api/admin/registrations/${bobReg!.id}/approve`, {
            headers: { 'x-csrf-token': subAdmin.csrf },
            data: {},
          })
        ).status(),
      ).toBe(403);
      expect(
        (
          await subAdmin.ctx.post(`/api/admin/registrations/${regAdmin1Id}/approve`, {
            headers: { 'x-csrf-token': subAdmin.csrf },
            data: {},
          })
        ).status(),
      ).toBe(403);

      // Role immutability: Approver cannot change requestedRole during approval (400)
      const roleMutateAttempt = await genericAdmin.ctx.post(`/api/admin/registrations/${aliceReg!.id}/approve`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
        data: { role: 'ADMIN' },
      });
      expect(roleMutateAttempt.status()).toBe(400);

      // Generic Admin approves Carol as Registered Admin, then verifies Registered Admin UI & M.4!
      const approveCarol = await genericAdmin.ctx.post(`/api/admin/registrations/${regAdmin1Id}/approve`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
        data: { remarks: 'Verified Registered Admin' },
      });
      expect(approveCarol.status()).toBe(200);

      // Verify Carol (Registered Admin) has isGenericAdmin=false and can approve Dave (another Admin!) + Bob (Sub-Admin)
      const carol = await apiLogin('carol.admin@aspirea.test', 'CarolPass!2026');
      expect(carol.status).toBe(200);
      expect(carol.user?.role).toBe('ADMIN');
      expect(carol.user?.isGenericAdmin).toBe(false);

      try {
        // M.4 Registered Admin CAN approve new Admin registration (Dave)
        const approveDave = await carol.ctx.post(`/api/admin/registrations/${regAdmin2Id}/approve`, {
          headers: { 'x-csrf-token': carol.csrf },
          data: { remarks: 'Approved by Registered Admin' },
        });
        expect(approveDave.status()).toBe(200);

        // M.10 Duplicate approval prevention: Generic Admin tries approving Dave again -> 409 Conflict
        const duplicateApprove = await genericAdmin.ctx.post(`/api/admin/registrations/${regAdmin2Id}/approve`, {
          headers: { 'x-csrf-token': genericAdmin.csrf },
          data: {},
        });
        expect(duplicateApprove.status()).toBe(409);

        // M.12 Registered Admin CANNOT disable, suspend, change role, or revoke Generic Admin (403)
        expect(
          (
            await carol.ctx.post(`/api/admin/users/${genericAdmin.user!.id}/status`, {
              headers: { 'x-csrf-token': carol.csrf },
              data: { status: 'SUSPENDED', reason: 'Attempt' },
            })
          ).status(),
        ).toBe(403);
        expect(
          (
            await carol.ctx.delete(`/api/admin/users/${genericAdmin.user!.id}/permissions`, {
              headers: { 'x-csrf-token': carol.csrf },
            })
          ).status(),
        ).toBe(403);
        expect(
          (
            await carol.ctx.put(`/api/admin/users/${genericAdmin.user!.id}/permissions`, {
              headers: { 'x-csrf-token': carol.csrf },
              data: { modules: [] },
            })
          ).status(),
        ).toBe(403);

        // Registered Admin approves Bob as Sub-Admin
        const approveBob = await carol.ctx.post(`/api/admin/registrations/${bobReg!.id}/approve`, {
          headers: { 'x-csrf-token': carol.csrf },
          data: {},
        });
        expect(approveBob.status()).toBe(200);

        // M.7 Sub-Admin approves Alice (Employee) through UI Registration Approvals queue on /cmsaspirea!
        await page.goto('/cmsaspirea');
        await page.locator('input[name="email"]').fill('subadmin@aspirea.test');
        await page.locator('input[name="password"]').fill('SubAdmin!2026');
        await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
        await expect(page.getByRole('heading', { name: 'Welcome to ASPIREA' })).toBeVisible();

        const sidebar = page.locator('aside.cms-sidebar-panel');
        // G.1 Sub-Admin must NOT see Page Assignments / Permission Management in sidebar
        await expect(sidebar.getByRole('button', { name: /Page Assignments|Permission Management/i })).toHaveCount(0);
        await sidebar.getByRole('button', { name: /Registration Approvals/i }).click();
        const aliceRow = page.locator('tr', { hasText: 'alice.emp@aspirea.test' });
        await expect(aliceRow).toBeVisible();
        await aliceRow.getByRole('button', { name: /^Approve$/i }).click();
        await expect(page.locator('.cms-notice')).toContainText('Approved Alice Employee');

        // Confirm Generic Admin sees duplicate blocked (Alice disappeared from PENDING queue)
        await page.getByRole('button', { name: 'Sign out' }).click();
        const adminDupAlice = await genericAdmin.ctx.post(`/api/admin/registrations/${aliceReg!.id}/approve`, {
          headers: { 'x-csrf-token': genericAdmin.csrf },
          data: {},
        });
        expect(adminDupAlice.status()).toBe(409);

        // Verify newly approved Dave (Registered Admin) & Alice (Employee) can sign in
        const dave = await apiLogin('dave.admin@aspirea.test', 'DavePass!2026');
        expect(dave.status).toBe(200);
        await dave.ctx.dispose();

        const alice = await apiLogin('alice.emp@aspirea.test', 'AlicePass!2026');
        expect(alice.status).toBe(200);
        // G.9 Newly approved Employee cannot edit sections or blogs without explicit permissions
        expect((await alice.ctx.get('/api/admin/blogs')).status()).toBe(403);
        await alice.ctx.dispose();

        // Check Sub-Admin cannot grant permissions via API either (G.1)
        const subGrantAttempt = await subAdmin.ctx.put(`/api/admin/users/${employee.user!.id}/assignments`, {
          headers: { 'x-csrf-token': subAdmin.csrf },
          data: { assignments: [] },
        });
        expect(subGrantAttempt.status()).toBe(403);
      } finally {
        await carol.ctx.dispose();
      }
    } finally {
      await genericAdmin.ctx.dispose();
      await subAdmin.ctx.dispose();
      await employee.ctx.dispose();
    }
  });

  test('B, C, D, E, F, G: Content Approval Preview (exact revision, Desktop/Mobile), My Drafts (no blogs), Independent Blog Perms, My Activity, App Logs Pagination & Revocation', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const genericAdmin = await apiLogin('admin@aspirea.test', 'AdminPass!2026');
    const subAdmin = await apiLogin('subadmin@aspirea.test', 'SubAdmin!2026');
    const employee = await apiLogin('employee@aspirea.test', 'Employee!2026');

    const empId = employee.user!.id;
    const subId = subAdmin.user!.id;

    // Locate About Us -> story section (clean isolated target, rolled back in finally)
    const wsRes = await genericAdmin.ctx.get('/api/admin/workspace');
    const ws = (await wsRes.json()) as {
      pages: Array<{ id: string; slug: string; title: string }>;
      sections: Array<{ id: string; pageId: string; sectionKey: string; liveContent?: Record<string, unknown> | null }>;
    };
    const aboutPage = ws.pages.find((p) => p.slug === 'corporate/about-us');
    const storySec = aboutPage ? ws.sections.find((s) => s.pageId === aboutPage.id && s.sectionKey === 'story') : undefined;
    const homePage = ws.pages.find((p) => p.slug === 'home');
    const homeHero = homePage ? ws.sections.find((s) => s.pageId === homePage.id && s.sectionKey === 'hero') : undefined;
    expect(aboutPage).toBeTruthy();
    expect(storySec).toBeTruthy();
    expect(homePage).toBeTruthy();
    expect(homeHero).toBeTruthy();

    const baselineStory = storySec!.liveContent ?? { title: 'About Aspirea', body: 'Baseline story copy' };

    try {
      // Grant Employee module.pages, module.section_editor, module.drafts, module.activity, PLUS PAGE access on About & Home,
      // AND independent Blog permissions WITHOUT blog.publish or blog.submit (to verify D.3 granularity!)
      const grantEmp = await genericAdmin.ctx.put(`/api/admin/users/${empId}/permissions`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
        data: {
          modules: ['module.dashboard', 'module.pages', 'module.section_editor', 'module.drafts', 'module.activity', 'module.blogs'],
          blogPermissions: ['blog.view', 'blog.create', 'blog.edit', 'blog.draft'],
          assignments: [
            {
              scope: 'PAGE',
              pageId: aboutPage!.id,
              canView: true,
              canCreate: true,
              canEdit: true,
              canDelete: false,
              canSubmit: true,
              canApprove: false,
              canPublish: false,
            },
            {
              scope: 'PAGE',
              pageId: homePage!.id,
              canView: true,
              canCreate: true,
              canEdit: true,
              canDelete: false,
              canSubmit: true,
              canApprove: false,
              canPublish: false,
            },
          ],
        },
      });
      expect(grantEmp.status()).toBe(200);

      // M.16 Grant Sub-Admin module.approvals + content.approve on About Us ONLY (not Home)
      const grantSub = await genericAdmin.ctx.put(`/api/admin/users/${subId}/permissions`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
        data: {
          modules: ['module.dashboard', 'module.pages', 'module.approvals', 'module.activity'],
          blogPermissions: [],
          assignments: [
            {
              scope: 'PAGE',
              pageId: aboutPage!.id,
              canView: true,
              canCreate: false,
              canEdit: false,
              canDelete: false,
              canSubmit: false,
              canApprove: true,
              canPublish: false,
            },
          ],
        },
      });
      expect(grantSub.status()).toBe(200);

      // D.3 & M.20 Employee with blog.edit/draft CAN create/save blog draft, CANNOT submit (403) or publish (403)
      const blogDraftRes = await employee.ctx.post('/api/admin/blogs', {
        headers: { 'x-csrf-token': employee.csrf },
        data: { title: 'Isolated Blog Draft For Test', content: 'Must never appear inside My Drafts tab!' },
      });
      expect(blogDraftRes.status()).toBe(201);
      const { id: isolatedBlogId } = (await blogDraftRes.json()) as { id: string };
      expect(
        (await employee.ctx.post(`/api/admin/blogs/${isolatedBlogId}/submit`, { headers: { 'x-csrf-token': employee.csrf }, data: {} })).status(),
      ).toBe(403);
      expect(
        (await employee.ctx.post(`/api/admin/blogs/${isolatedBlogId}/publish`, { headers: { 'x-csrf-token': employee.csrf }, data: {} })).status(),
      ).toBe(403);

      // Create Employee draft vA on About Story (text + image modification) and submit it
      const submittedPayload = {
        ...baselineStory,
        title: 'Submitted Exact Revision vA Title',
        body: 'Exact submitted paragraph vA for approver preview verification.',
        image: '/images/hero-1.jpg',
      };
      const vARes = await employee.ctx.post(`/api/admin/sections/${storySec!.id}/versions`, {
        headers: { 'x-csrf-token': employee.csrf },
        data: { content: submittedPayload },
      });
      expect(vARes.status()).toBe(201);
      const { id: vAId } = (await vARes.json()) as { id: string };

      const subARes = await employee.ctx.post(`/api/admin/versions/${vAId}/submit`, {
        headers: { 'x-csrf-token': employee.csrf },
        data: {},
      });
      expect(subARes.status()).toBe(200);
      const { requestId: appReqId } = (await subARes.json()) as { requestId: string };

      // M.17 Employee IMMEDIATELY creates a NEWER unsubmitted draft vB -> Approver Preview MUST still show exact submitted vA!
      const newerDraftPayload = {
        ...baselineStory,
        title: 'Newer Unsubmitted Draft vB Should Not Affect Pending Preview',
        body: 'Different newer draft text vB.',
      };
      const vBRes = await employee.ctx.post(`/api/admin/sections/${storySec!.id}/versions`, {
        headers: { 'x-csrf-token': employee.csrf },
        data: { content: newerDraftPayload },
      });
      expect(vBRes.status()).toBe(201);

      // Also touch Home Hero so My Activity shows multi-page counts (M.24)
      const homeVRes = await employee.ctx.post(`/api/admin/sections/${homeHero!.id}/versions`, {
        headers: { 'x-csrf-token': employee.csrf },
        data: { content: { ...(homeHero!.liveContent ?? {}), title: 'Employee Home Activity Touch' } },
      });
      expect(homeVRes.status()).toBe(201);

      // M.19 Sub-Admin cannot preview approval outside delegated scope OR unauthorized user cannot access approval preview
      const unauthEmpPreviewCheck = await apiLogin('alice.emp@aspirea.test', 'AlicePass!2026').catch(() => null);
      if (unauthEmpPreviewCheck && unauthEmpPreviewCheck.status === 200) {
        expect((await unauthEmpPreviewCheck.ctx.get(`/api/admin/approvals/${appReqId}/preview`)).status()).toBe(403);
        await unauthEmpPreviewCheck.ctx.dispose();
      }

      // Sign in as Employee in Browser -> Verify M.13 (Editor Preview), M.21 & M.22 (My Drafts NO blogs + only page-section drafts), M.24 & M.25 (My Activity page-wise + Details)
      await page.goto('/cmsaspirea');
      await page.locator('input[name="email"]').fill('employee@aspirea.test');
      await page.locator('input[name="password"]').fill('Employee!2026');
      await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
      await expect(page.getByRole('heading', { name: 'Welcome to ASPIREA' })).toBeVisible();

      const sidebar = page.locator('aside.cms-sidebar-panel');

      // M.21 & M.22 Check My Drafts tab: MUST show page-section drafts, NEVER show "Isolated Blog Draft For Test"
      await sidebar.getByRole('button', { name: 'My Drafts' }).click();
      await expect(page.getByRole('heading', { name: /My Drafts \(Website Page Sections\)/i })).toBeVisible();
      await expect(page.locator('table')).toContainText('Submitted Exact Revision vA Title');
      await expect(page.locator('table')).not.toContainText('Isolated Blog Draft For Test');

      // M.24 & M.25 Check My Activity page-wise summary cards + Details modal
      await sidebar.getByRole('button', { name: 'My Activity' }).click();
      await expect(page.getByRole('heading', { name: /My Activity History/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /About/i }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Home/i }).first()).toBeVisible();
      await page.getByRole('button', { name: 'Details' }).first().click();
      await expect(page.getByRole('dialog')).toContainText('Action Performed');
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

      // M.13 Editor preview toggle
      await sidebar.getByRole('button', { name: 'My Assigned Pages' }).click();
      await page.locator('h3', { hasText: /^About Us$/i }).first().click();
      await page.getByRole('button', { name: 'Edit section' }).first().click();
      await page.getByRole('button', { name: 'Preview', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Mobile View (390px)' })).toBeVisible();
      await page.getByRole('button', { name: 'Mobile View (390px)' }).click();
      await page.getByRole('button', { name: 'Close preview' }).click();
      await page.getByRole('button', { name: 'Sign out' }).click();

      // M.16 Verify Sub-Admin can also preview Employee's submitted revision read-only!
      const subPreviewRes = await subAdmin.ctx.get(`/api/admin/approvals/${appReqId}/preview`);
      expect(subPreviewRes.status()).toBe(200);
      const subPreviewJson = (await subPreviewRes.json()) as { proposedContent: { title?: string } };
      expect(subPreviewJson.proposedContent.title).toBe('Submitted Exact Revision vA Title');

      // M.15, M.17, M.18 Sign in as Main Admin -> Content Approvals -> Preview Changes -> verifies EXACT vA (NOT vB!) + Closing Preview leaves live unchanged!
      await page.goto('/admin');
      await page.locator('input[name="email"]').fill('admin@aspirea.test');
      await page.locator('input[name="password"]').fill('AdminPass!2026');
      await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
      await expect(page.getByRole('heading', { name: 'Main Admin Console' })).toBeVisible();

      await sidebar.getByRole('button', { name: 'Content Approvals' }).click();
      const targetApprovalCard = page
        .locator('div')
        .filter({ hasText: /Submitted Exact Revision vA Title|story · v/i })
        .filter({ hasText: 'Submitted by Test Employee' })
        .filter({ has: page.getByRole('button', { name: 'Preview Changes' }) })
        .last();
      await targetApprovalCard.getByRole('button', { name: 'Preview Changes' }).click();

      const modal = page.getByRole('dialog');
      await expect(modal).toContainText('Submitted Exact Revision vA Title');
      await expect(modal).not.toContainText('Newer Unsubmitted Draft vB Should Not Affect Pending Preview');
      await modal.getByRole('button', { name: 'Mobile View (390px)' }).click();
      await modal.getByRole('button', { name: 'Current Live Content' }).click();
      await modal.getByRole('button', { name: 'Close Preview' }).first().click();

      // M.18 Previewing must NOT publish the change automatically
      const aboutCheckPage = await page.context().newPage();
      await aboutCheckPage.goto('/corporate/about-us/');
      await expect(aboutCheckPage.locator('body')).not.toContainText('Submitted Exact Revision vA Title');
      await aboutCheckPage.close();

      // Now approve & publish vA cleanly, verify it appears on /corporate/about-us/
      await targetApprovalCard.getByRole('button', { name: /Approve & Publish/i }).click();
      await expect(page.locator('.cms-notice')).toContainText('Approved & published');

      const publishedAboutPage = await page.context().newPage();
      await publishedAboutPage.goto('/corporate/about-us/');
      await expect(publishedAboutPage.locator('body')).toContainText('Submitted Exact Revision vA Title');
      await publishedAboutPage.close();

      // M.26 Verify Application Logs UI is hidden from Admin Dashboard while backend logging APIs remain operational & paginated, plus Audit Logs pagination UI
      await expect(sidebar.getByRole('button', { name: /Application Logs/i })).toHaveCount(0);
      await expect(page.locator('main')).not.toContainText(/Application Logs \(R2\)|Application Logs \(Cloudflare R2\)/i);

      const backendAppLogsRes = await genericAdmin.ctx.get('/api/admin/app-logs?page=1&pageSize=10');
      expect(backendAppLogsRes.status()).toBe(200);
      const backendAppLogsJson = (await backendAppLogsRes.json()) as { items: Array<Record<string, unknown>>; total: number };
      expect(backendAppLogsJson.total).toBeGreaterThanOrEqual(1);
      expect(JSON.stringify(backendAppLogsJson.items)).not.toContain('AdminPass!2026');

      const backendR2LogsRes = await genericAdmin.ctx.get('/api/admin/logs?page=1&pageSize=10');
      expect(backendR2LogsRes.status()).toBe(200);

      await sidebar.getByRole('button', { name: 'Audit Logs' }).click();
      await expect(page.getByLabel('Audit logs per page')).toBeVisible();
      await expect(page.getByText(/Showing \d+-\d+ of \d+ logs · Page \d+ of \d+/i)).toBeVisible();

      // M.27 & G.8 Permission Revocation: Admin revokes Employee permissions via API -> Employee blocked from further edits/blogs,
      // while previously approved/published content on /about & Employee's existing vB draft remain intact!
      const revokeRes = await genericAdmin.ctx.delete(`/api/admin/users/${empId}/permissions`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
      });
      expect(revokeRes.status()).toBe(200);

      // Employee now gets 403 on section edit and blogs
      expect(
        (
          await employee.ctx.post(`/api/admin/sections/${storySec!.id}/versions`, {
            headers: { 'x-csrf-token': employee.csrf },
            data: { content: { title: 'After Revoke Edit Attempt' } },
          })
        ).status(),
      ).toBe(403);
      expect((await employee.ctx.get('/api/admin/blogs')).status()).toBe(403);

      // Existing drafts in D1 remain preserved cleanly for Admin inspection
      const adminVersionsAfterRevoke = await genericAdmin.ctx.get(`/api/admin/sections/${storySec!.id}/versions`);
      expect(adminVersionsAfterRevoke.status()).toBe(200);
      const versJson = (await adminVersionsAfterRevoke.json()) as { versions: Array<{ content: { title?: string } }> };
      expect(versJson.versions.some((v) => v.content?.title === 'Newer Unsubmitted Draft vB Should Not Affect Pending Preview')).toBe(true);

      // G.7 Module-inheritance check: grant Employee PageAssignment for story WITHOUT module.section_editor -> edit MUST remain 403!
      await genericAdmin.ctx.put(`/api/admin/users/${empId}/permissions`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
        data: {
          modules: ['module.dashboard', 'module.pages'], // deliberately omit module.section_editor!
          assignments: [
            {
              scope: 'PAGE',
              pageId: aboutPage!.id,
              canView: true,
              canCreate: true,
              canEdit: true,
              canDelete: false,
              canSubmit: true,
              canApprove: false,
              canPublish: false,
            },
          ],
        },
      });
      expect(
        (
          await employee.ctx.post(`/api/admin/sections/${storySec!.id}/versions`, {
            headers: { 'x-csrf-token': employee.csrf },
            data: { content: { title: 'Module Inheritance Bypass Probe' } },
          })
        ).status(),
      ).toBe(403);
    } finally {
      // M.29 Restore baseline live content on story section so website content remains unchanged
      await genericAdmin.ctx.post(`/api/admin/sections/${storySec!.id}/versions`, {
        headers: { 'x-csrf-token': genericAdmin.csrf },
        data: { content: baselineStory },
      });
      const storyVersRes = await genericAdmin.ctx.get(`/api/admin/sections/${storySec!.id}/versions`);
      if (storyVersRes.ok()) {
        const storyVers = ((await storyVersRes.json()) as { versions: Array<{ id: string; number: number }> }).versions;
        if (storyVers[0]) {
          await genericAdmin.ctx.post(`/api/admin/versions/${storyVers[0].id}/publish`, {
            headers: { 'x-csrf-token': genericAdmin.csrf },
            data: { reason: 'E2E baseline cleanup' },
          });
        }
      }
      await genericAdmin.ctx.delete(`/api/admin/users/${empId}/permissions`, { headers: { 'x-csrf-token': genericAdmin.csrf } }).catch(() => undefined);
      await genericAdmin.ctx.delete(`/api/admin/users/${subId}/permissions`, { headers: { 'x-csrf-token': genericAdmin.csrf } }).catch(() => undefined);
      await genericAdmin.ctx.dispose();
      await subAdmin.ctx.dispose();
      await employee.ctx.dispose();
    }
  });
});
