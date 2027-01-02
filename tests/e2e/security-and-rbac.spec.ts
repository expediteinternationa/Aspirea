import { expect, request as playwrightRequest, test } from '@playwright/test';

const API_BASE = process.env.TEST_API_BASE ?? 'http://127.0.0.1:8788';
const OBS_TOKEN = process.env.TEST_OBS_TOKEN ?? 'test-obs-token';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

async function loginApi(email: string, password: string) {
  const ctx = await playwrightRequest.newContext({ baseURL: API_BASE });
  const res = await ctx.post('/api/auth/login', {
    data: { email, password },
  });
  expect(res.status(), `Expected 200 login for ${email}`).toBe(200);
  const body = (await res.json()) as { csrfToken?: string; user: { id: string; role: string } };
  return { ctx, csrf: body.csrfToken ?? '', user: body.user };
}

test.describe('Phase 8: OWASP Security, CSRF, XSS Sanitization, Media Validation & RBAC Enforcement', () => {
  test('Security headers, unauthenticated blocks, CSRF enforcement & invalid auth boundaries', async ({ request }) => {
    // 1. Public API carries hardening headers
    const pubRes = await request.get(`${API_BASE}/api/public/settings`);
    expect(pubRes.status()).toBe(200);
    expect(pubRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(pubRes.headers()['x-frame-options']).toBe('DENY');

    // 2. Unauthenticated admin & R2 log query calls denied
    expect((await request.get(`${API_BASE}/api/admin/me`)).status()).toBe(401);
    expect((await request.get(`${API_BASE}/api/admin/users`)).status()).toBe(401);
    expect((await request.get(`${API_BASE}/api/observability/logs`)).status()).toBe(401);
    expect((await request.get(`${API_BASE}/api/observability/r2-objects`)).status()).toBe(401);

    // Bearer token grants access to R2 logs API
    const okObs = await request.get(`${API_BASE}/api/observability/r2-objects?prefix=logs/`, {
      headers: { authorization: `Bearer ${OBS_TOKEN}` },
    });
    expect(okObs.status()).toBe(200);

    // 3. Registration negative/boundary cases
    const weakPw = await request.post(`${API_BASE}/api/auth/register`, {
      data: { name: 'Weak', email: 'weak@aspirea.test', password: '123', confirmPassword: '123' },
    });
    expect(weakPw.status()).toBe(400);

    const mismatchPw = await request.post(`${API_BASE}/api/auth/register`, {
      data: { name: 'Mismatch', email: 'mismatch@aspirea.test', password: 'ValidPass!2026', confirmPassword: 'OtherPass!2026' },
    });
    expect(mismatchPw.status()).toBe(400);

    const dupEmail = await request.post(`${API_BASE}/api/auth/register`, {
      data: { name: 'Dup', email: 'admin@aspirea.test', password: 'ValidPass!2026', confirmPassword: 'ValidPass!2026' },
    });
    expect(dupEmail.status()).toBe(409);

    // 4. CSRF token required on mutating admin endpoints & logout
    const adminSession = await loginApi('admin@aspirea.test', 'AdminPass!2026');
    try {
      const noCsrf = await adminSession.ctx.post('/api/admin/blog-categories', {
        data: { name: 'CSRF Probe' },
      });
      expect(noCsrf.status()).toBe(403);

      const noCsrfLogout = await adminSession.ctx.post('/api/auth/logout', {
        data: {},
      });
      expect(noCsrfLogout.status()).toBe(403);

      // Valid CSRF logout works
      const okLogout = await adminSession.ctx.post('/api/auth/logout', {
        headers: { 'x-csrf-token': adminSession.csrf },
        data: {},
      });
      expect(okLogout.status()).toBe(200);
    } finally {
      await adminSession.ctx.dispose();
    }
  });

  test('Media upload security (reject SVG XSS & magic-byte spoofing), CSP media headers & pending media lock', async ({
    request,
  }) => {
    const admin = await loginApi('admin@aspirea.test', 'AdminPass!2026');
    const emp = await loginApi('employee@aspirea.test', 'Employee!2026');
    let uploadedMediaId = '';

    try {
      // 1. SVG script upload blocked (415)
      const svgRes = await admin.ctx.post('/api/admin/media', {
        headers: { 'x-csrf-token': admin.csrf },
        multipart: {
          file: {
            name: 'evil.svg',
            mimeType: 'image/svg+xml',
            buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
          },
        },
      });
      expect(svgRes.status()).toBe(415);

      // 2. Spoofed HTML bytes disguised as image/png rejected (415)
      const spoofRes = await admin.ctx.post('/api/admin/media', {
        headers: { 'x-csrf-token': admin.csrf },
        multipart: {
          file: {
            name: 'fake.png',
            mimeType: 'image/png',
            buffer: Buffer.from('<html><body><script>alert(1)</script></body></html>'),
          },
        },
      });
      expect(spoofRes.status()).toBe(415);

      // 3. Valid PNG upload succeeds & serves with sandbox CSP + nosniff
      const validRes = await admin.ctx.post('/api/admin/media', {
        headers: { 'x-csrf-token': admin.csrf },
        multipart: {
          altText: 'Security QA Pixel',
          file: { name: 'qa-pixel.png', mimeType: 'image/png', buffer: TINY_PNG },
        },
      });
      expect(validRes.status()).toBe(201);
      const uploaded = (await validRes.json()) as { id: string; key: string; publicUrl: string };
      uploadedMediaId = uploaded.id;

      const fetchMedia = await request.get(`${API_BASE}/api/public/media/${encodeURIComponent(uploaded.key)}`);
      expect(fetchMedia.status()).toBe(200);
      expect(fetchMedia.headers()['x-content-type-options']).toBe('nosniff');
      expect(fetchMedia.headers()['content-security-policy']).toContain('sandbox');

      // 4. Another user (employee) cannot update or delete Admin's media (403)
      const empPatch = await emp.ctx.patch(`/api/admin/media/${uploaded.id}`, {
        headers: { 'x-csrf-token': emp.csrf },
        data: { altText: 'Tampered alt' },
      });
      expect(empPatch.status()).toBe(403);

      const empDelete = await emp.ctx.delete(`/api/admin/media/${uploaded.id}`, {
        headers: { 'x-csrf-token': emp.csrf },
      });
      expect(empDelete.status()).toBe(403);
    } finally {
      if (uploadedMediaId) {
        await admin.ctx.delete(`/api/admin/media/${uploadedMediaId}`, {
          headers: { 'x-csrf-token': admin.csrf },
        });
      }
      await admin.ctx.dispose();
      await emp.ctx.dispose();
    }
  });

  test('RBAC & workflow guards: Sub-Admin approval bypass prevented, Employee restrictions, Admin no-submit, Blog validation', async () => {
    const admin = await loginApi('admin@aspirea.test', 'AdminPass!2026');
    const sub = await loginApi('subadmin@aspirea.test', 'SubAdmin!2026');
    const emp = await loginApi('employee@aspirea.test', 'Employee!2026');

    try {
      // 1. Sub-Admin cannot read R2 observability logs (403) or view PENDING/REJECTED users via /users
      const subLogs = await sub.ctx.get('/api/admin/logs');
      expect(subLogs.status()).toBe(403);

      // Register a pending employee and confirm Sub-Admin cannot bypass Main Admin approval via /enable or /disable
      await admin.ctx.post('/api/auth/register', {
        data: { name: 'Bypass Probe', email: 'bypass-probe@aspirea.test', password: 'BypassPass!2026', confirmPassword: 'BypassPass!2026' },
      });
      const adminUsersRes = await admin.ctx.get('/api/admin/users');
      const adminUsers = ((await adminUsersRes.json()) as { users: Array<{ id: string; email: string; accountStatus: string }> }).users;
      const probeUser = adminUsers.find((u) => u.email === 'bypass-probe@aspirea.test');
      expect(probeUser?.accountStatus).toBe('PENDING_APPROVAL');

      const subListRes = await sub.ctx.get('/api/admin/users');
      const subUsers = ((await subListRes.json()) as { users: Array<{ email: string; role: string }> }).users;
      expect(subUsers.some((u) => u.role === 'ADMIN')).toBe(false);
      expect(subUsers.some((u) => u.email === 'bypass-probe@aspirea.test')).toBe(false);

      const subEnablePending = await sub.ctx.post(`/api/admin/users/${probeUser!.id}/enable`, {
        headers: { 'x-csrf-token': sub.csrf },
        data: {},
      });
      expect([403, 409]).toContain(subEnablePending.status());

      // Main Admin rejects probeUser -> Sub-Admin still cannot enable REJECTED user
      await admin.ctx.post(`/api/admin/users/${probeUser!.id}/reject`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {},
      });
      const subEnableRejected = await sub.ctx.post(`/api/admin/users/${probeUser!.id}/enable`, {
        headers: { 'x-csrf-token': sub.csrf },
        data: {},
      });
      expect([403, 409]).toContain(subEnableRejected.status());

      // 2. Navigation URL validation blocks javascript: XSS schemes
      const navRes = await admin.ctx.get('/api/admin/navigation');
      const navJson = (await navRes.json()) as { items: Array<Record<string, unknown>> };
      const badNav = await admin.ctx.put('/api/admin/navigation', {
        headers: { 'x-csrf-token': admin.csrf },
        data: {
          items: [...navJson.items, { label: 'Evil', href: 'javascript:alert(1)', location: 'HEADER', sortOrder: 99, visible: true }],
        },
      });
      expect(badNav.status()).toBe(400);

      // 3. Blog validation: empty category name returns 400; Employee blog access denied (403) until Admin explicitly grants blog permissions
      const emptyCat = await admin.ctx.post('/api/admin/blog-categories', {
        headers: { 'x-csrf-token': admin.csrf },
        data: { name: '!!!' },
      });
      expect(emptyCat.status()).toBe(400);

      const ungrantedEmpBlog = await emp.ctx.post('/api/admin/blogs', {
        headers: { 'x-csrf-token': emp.csrf },
        data: { title: 'Ungranted Attempt', content: 'Should fail 403' },
      });
      expect(ungrantedEmpBlog.status()).toBe(403);

      // Admin grants granular blog authoring permissions (NO publish) to Employee
      const grantEmpBlog = await admin.ctx.put(`/api/admin/users/${emp.user.id}/permissions`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {
          modules: ['module.dashboard', 'module.blogs', 'module.activity'],
          blogPermissions: ['blog.view', 'blog.create', 'blog.edit', 'blog.draft', 'blog.submit'],
        },
      });
      expect(grantEmpBlog.status()).toBe(200);

      // Unsafe blog featuredImageUrl rejected
      const badBlogImg = await emp.ctx.post('/api/admin/blogs', {
        headers: { 'x-csrf-token': emp.csrf },
        data: { title: 'Bad Image Blog', content: 'Body', featuredImageUrl: 'javascript:alert(1)' },
      });
      expect(badBlogImg.status()).toBe(400);

      // Employee creates blog -> submits -> cannot self-publish (403) -> Main Admin approves/publishes -> Employee cannot edit published blog back to draft (409)
      const empBlog = await emp.ctx.post('/api/admin/blogs', {
        headers: { 'x-csrf-token': emp.csrf },
        data: { title: 'Security Workflow Blog', content: 'Initial verified content', excerpt: 'QA excerpt' },
      });
      expect(empBlog.status()).toBe(201);
      const { id: blogId } = (await empBlog.json()) as { id: string };

      const empDirectPub = await emp.ctx.post(`/api/admin/blogs/${blogId}/publish`, {
        headers: { 'x-csrf-token': emp.csrf },
        data: {},
      });
      expect(empDirectPub.status()).toBe(403);

      const empSubmit = await emp.ctx.post(`/api/admin/blogs/${blogId}/submit`, {
        headers: { 'x-csrf-token': emp.csrf },
        data: {},
      });
      expect(empSubmit.status()).toBe(200);

      // Cannot edit while PENDING_APPROVAL
      const editPending = await emp.ctx.put(`/api/admin/blogs/${blogId}`, {
        headers: { 'x-csrf-token': emp.csrf },
        data: { title: 'Tampered', content: 'Tampered' },
      });
      expect(editPending.status()).toBe(409);

      // Main Admin direct publish succeeds; Main Admin calling /submit is blocked (400);
      // Sub-Admin without blog oversight of Main Admin cannot inspect Admin draft versions (403 IDOR check)
      const adminBlog = await admin.ctx.post('/api/admin/blogs', {
        headers: { 'x-csrf-token': admin.csrf },
        data: { title: 'Admin Direct Blog', content: 'Admin content' },
      });
      const { id: adminBlogId } = (await adminBlog.json()) as { id: string };
      const subVersions = await sub.ctx.get(`/api/admin/blogs/${adminBlogId}/versions`);
      expect(subVersions.status()).toBe(403);
      const adminSubmit = await admin.ctx.post(`/api/admin/blogs/${adminBlogId}/submit`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {},
      });
      expect(adminSubmit.status()).toBe(400);
      await admin.ctx.post(`/api/admin/blogs/${adminBlogId}/publish`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {},
      });
      await admin.ctx.post(`/api/admin/blogs/${adminBlogId}/archive`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {},
      });

      // Approve & publish employee blog -> confirm employee cannot unpublish/edit it via PUT (409)
      await admin.ctx.post(`/api/admin/blogs/${blogId}/publish`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {},
      });
      const empEditPublished = await emp.ctx.put(`/api/admin/blogs/${blogId}`, {
        headers: { 'x-csrf-token': emp.csrf },
        data: { title: 'Attempted Unpublish', content: 'No' },
      });
      expect(empEditPublished.status()).toBe(409);
      await admin.ctx.post(`/api/admin/blogs/${blogId}/archive`, {
        headers: { 'x-csrf-token': admin.csrf },
        data: {},
      });

      // 4. Employee cannot access Admin UI workspace on /admin or perform unassigned section edits
      const wsRes = await admin.ctx.get('/api/admin/workspace');
      const ws = (await wsRes.json()) as {
        pages: Array<{ id: string; slug: string }>;
        sections: Array<{ id: string; pageId: string }>;
      };
      const ethicsPage = ws.pages.find((p) => p.slug === 'corporate/ethics');
      const ethicsSectionId = ethicsPage ? ws.sections.find((s) => s.pageId === ethicsPage.id)?.id : undefined;
      expect(ethicsSectionId).toBeTruthy();
      if (ethicsSectionId) {
        const empUnauthorizedEdit = await emp.ctx.post(`/api/admin/sections/${ethicsSectionId}/versions`, {
          headers: { 'x-csrf-token': emp.csrf },
          data: { content: { title: 'Unauthorized' } },
        });
        expect(empUnauthorizedEdit.status()).toBe(403);
      }
    } finally {
      await admin.ctx.dispose();
      await sub.ctx.dispose();
      await emp.ctx.dispose();
    }
  });

  test('XSS HTML sanitization in Hero section & Employee restricted UI on /admin', async ({ page }) => {
    const admin = await loginApi('admin@aspirea.test', 'AdminPass!2026');
    const wsRes = await admin.ctx.get('/api/admin/workspace');
    const ws = (await wsRes.json()) as {
      pages: Array<{ id: string; slug: string }>;
      sections: Array<{ id: string; pageId: string; sectionKey: string; liveContent?: Record<string, unknown> | null }>;
    };
    const homePage = ws.pages.find((p) => p.slug === 'home');
    const heroSection = homePage ? ws.sections.find((s) => s.pageId === homePage.id && s.sectionKey === 'hero') : undefined;
    const originalContent = heroSection?.liveContent ?? null;

    let restored = false;
    try {
      if (heroSection && originalContent && Array.isArray(originalContent.slides) && originalContent.slides.length > 0) {
        const mutated = {
          ...originalContent,
          slides: originalContent.slides.map((s: Record<string, unknown>, i: number) =>
            i === 0
              ? {
                  ...s,
                  title: 'Design Precision<img src=x onerror="window.__aspireaXss=1"><script>window.__aspireaXss=2</script>',
                  ctaHref: 'javascript:alert(1)',
                }
              : s,
          ),
        };
        const vRes = await admin.ctx.post(`/api/admin/sections/${heroSection.id}/versions`, {
          headers: { 'x-csrf-token': admin.csrf },
          data: { content: mutated },
        });
        expect(vRes.status()).toBe(201);
        const { id: vid } = (await vRes.json()) as { id: string };
        await admin.ctx.post(`/api/admin/versions/${vid}/publish`, {
          headers: { 'x-csrf-token': admin.csrf },
          data: { reason: 'XSS probe' },
        });

        await page.goto('/');
        await page.waitForLoadState('networkidle');
        const xssState = await page.evaluate(() => {
          const w = window as unknown as { __aspireaXss?: number };
          const h1 = document.querySelector('h1');
          const badImg = h1?.querySelector('img[onerror]') ?? h1?.querySelector('script');
          const ctaHref = document.querySelector('.hero-actions a')?.getAttribute('href') ?? '';
          return { xssFlag: w.__aspireaXss ?? null, hasBadTag: Boolean(badImg), ctaHref };
        });
        expect(xssState.xssFlag).toBeNull();
        expect(xssState.hasBadTag).toBe(false);
        expect(xssState.ctaHref).not.toMatch(/^javascript:/i);

        // Restore original clean hero content
        await admin.ctx.post(`/api/admin/sections/${heroSection.id}/rollback`, {
          headers: { 'x-csrf-token': admin.csrf },
          data: {},
        });
        restored = true;
      }

      // Verify EMPLOYEE signing in on /admin sees Restricted Access screen
      await page.goto('/admin');
      await page.locator('input[name="email"]').fill('employee@aspirea.test');
      await page.locator('input[name="password"]').fill('Employee!2026');
      await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
      await expect(page.getByRole('heading', { name: 'Main Admin Access Only' })).toBeVisible();
      await page.getByRole('link', { name: /Open CMS Portal/i }).click();
      await expect(page).toHaveURL(/\/cmsaspirea/);
      await expect(page.getByRole('heading', { name: 'Welcome to ASPIREA' })).toBeVisible();
      await page.getByRole('button', { name: 'Sign out' }).click();
    } finally {
      if (!restored && heroSection && originalContent) {
        await admin.ctx.post(`/api/admin/sections/${heroSection.id}/rollback`, {
          headers: { 'x-csrf-token': admin.csrf },
          data: {},
        });
      }
      await admin.ctx.dispose();
    }
  });
});
