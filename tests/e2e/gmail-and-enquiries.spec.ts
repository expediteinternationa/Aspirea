import { expect, test } from '@playwright/test';

const API_BASE = process.env.TEST_API_BASE ?? 'http://127.0.0.1:8788';
const EMAIL_RELAY = process.env.TEST_EMAIL_RELAY ?? 'http://127.0.0.1:3199';

async function resetRelay() {
  const res = await fetch(`${EMAIL_RELAY}/_control`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reset: true }),
  });
  expect(res.ok).toBe(true);
}

async function setRelayFail(forceFail: boolean) {
  const res = await fetch(`${EMAIL_RELAY}/_control`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ forceFail }),
  });
  expect(res.ok).toBe(true);
}

async function inspectRelay() {
  const res = await fetch(`${EMAIL_RELAY}/_inspect`);
  expect(res.ok).toBe(true);
  return (await res.json()) as {
    oauthRequests: Array<{ clientId: string; grantType: string }>;
    smtpChecks: Array<{ authMode: string; smtpHost: string; smtpPort: number; encryption: string; senderEmail: string }>;
    sentEmails: Array<{
      authMode: string;
      senderEmail: string;
      to: string[];
      cc: string[];
      bcc: string[];
      envelopeRecipients: string[];
      replyTo: string | null;
      subject: string;
      textBody: string;
      htmlBody: string;
      rawMime: string;
      attachments?: Array<{ filename: string; contentType: string; sizeBytes: number }>;
    }>;
  };
}

async function verifyEmailOtpViaRelay(container: import('@playwright/test').Locator, email: string) {
  await container.getByRole('button', { name: /Send Email OTP/i }).click();
  await expect(container.locator('.otp-demo')).toBeVisible();
  let otp = '';
  await expect
    .poll(async () => {
      const relay = await inspectRelay();
      const mail = [...relay.sentEmails]
        .reverse()
        .find((m) => m.to.includes(email) && m.subject.includes('Email Verification OTP'));
      otp = mail?.textBody.match(/\b(\d{6})\b/)?.[1] ?? '';
      return otp;
    })
    .toMatch(/^\d{6}$/);
  await container.locator('input[name="emailOtp"]').fill(otp);
  await container.getByRole('button', { name: /Verify Email OTP/i }).click();
  await expect(container.locator('.otp-status.verified')).toContainText('Email address verified');
}

async function loginApi(request: import('@playwright/test').APIRequestContext, email: string, password: string) {
  const res = await request.post(`${API_BASE}/api/auth/login`, {
    data: { email, password },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { csrfToken: string; user: { id: string; role: string } };
  const cookieHeader = res
    .headersArray()
    .filter((h) => h.name.toLowerCase() === 'set-cookie')
    .map((h) => h.value.split(';')[0])
    .join('; ');
  return { csrfToken: body.csrfToken, cookieHeader, user: body.user };
}

test.describe('Admin-Controlled Gmail SMTP, Enquiry Workflow & RBAC', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
  });

  test('Email Configuration (OAuth 2.0 + App Password), Enquiries Workflow, Reply-To, BCC privacy, Failure/Retry & RBAC', async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    await resetRelay();

    // 1. Security: Unauthenticated & Employee & ungranted Sub-Admin access checks
    const unauthSettings = await request.get(`${API_BASE}/api/admin/email-settings`);
    expect(unauthSettings.status()).toBe(401);
    const unauthEnquiries = await request.get(`${API_BASE}/api/admin/enquiries`);
    expect(unauthEnquiries.status()).toBe(401);

    const empSess = await loginApi(request, 'employee@aspirea.test', 'Employee!2026');
    expect(
      (
        await request.get(`${API_BASE}/api/admin/email-settings`, {
          headers: { cookie: empSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.put(`${API_BASE}/api/admin/email-settings`, {
          headers: { cookie: empSess.cookieHeader, 'x-csrf-token': empSess.csrfToken },
          data: { receiverEmail: 'hacker@example.com' },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(`${API_BASE}/api/admin/email-logs`, {
          headers: { cookie: empSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(`${API_BASE}/api/admin/enquiries/export`, {
          headers: { cookie: empSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);

    const subSess = await loginApi(request, 'subadmin@aspirea.test', 'SubAdmin!2026');
    expect(
      (
        await request.get(`${API_BASE}/api/admin/email-settings`, {
          headers: { cookie: subSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(`${API_BASE}/api/admin/enquiries`, {
          headers: { cookie: subSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);

    // 2. Admin logs into /admin -> System Settings -> Email Configuration
    await page.goto('/admin');
    await page.locator('input[name="email"]').fill('admin@aspirea.test');
    await page.locator('input[name="password"]').fill('AdminPass!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Main Admin Console' })).toBeVisible();

    const sidebar = page.getByRole('complementary', { name: 'CMS Navigation' });
    await sidebar.getByRole('button', { name: 'System Settings' }).click();
    await expect(page.getByLabel(/Session Idle Auto Sign-Out \(Minutes\)/i)).toHaveValue('10');
    await expect(page.getByLabel(/Password Auto-Expiry/i)).toHaveValue('90');
    await page.getByRole('button', { name: 'Email Configuration' }).first().click();

    // Verify default Gmail SMTP values
    await expect(page.getByLabel('SMTP Provider')).toHaveValue('GMAIL');
    await expect(page.getByLabel('SMTP Host')).toHaveValue('smtp.gmail.com');
    await expect(page.getByLabel('SMTP Port')).toHaveValue('587');
    await expect(page.getByLabel('Encryption')).toHaveValue('STARTTLS');

    // Configure Gmail OAuth 2.0 + multiple receivers + CC + BCC
    const oauthClientSecretSentinel = 'SECRET-OAUTH-CLIENT-DO-NOT-LEAK';
    const oauthRefreshSentinel = 'REFRESH-TOKEN-DO-NOT-LEAK';
    await page.getByLabel('OAuth 2.0 Client ID').fill('aspirea-oauth-client.apps.googleusercontent.com');
    await page.getByLabel('OAuth 2.0 Client Secret').fill(oauthClientSecretSentinel);
    await page.getByLabel('OAuth 2.0 Refresh Token').fill(oauthRefreshSentinel);
    await page.getByLabel('Sender Email (Authenticated Gmail)').fill('notifications@aspirea.in');
    await page.getByLabel('Sender Display Name').fill('ASPIREA Concierge');
    await page.getByLabel('Receiver Email (Primary Admin Inbox)').fill('primary-inbox@aspirea.in');
    await page.getByLabel('Additional Receiver Emails (Comma-Separated)').fill('projects-team@aspirea.in, design-desk@aspirea.in');
    await page.getByLabel('CC Email (Optional, Comma-Separated)').fill('director@aspirea.in');
    await page.getByLabel('BCC Email (Optional, Hidden From Headers)').fill('secret-bcc@aspirea.in');
    await page.getByLabel('Reply-To Email (For Auto-Reply & Test Emails)').fill('support@aspirea.in');
    await page.getByLabel('Email Subject Template').fill('Enquiry {{reference}} - {{name}} ({{service}})');

    await page.getByRole('button', { name: 'Save Email Settings' }).click();
    await expect(page.locator('.cms-notice')).toContainText('saved securely');

    // Verify secrets are NOT echoed back in DOM inputs or API JSON
    await expect(page.getByLabel('OAuth 2.0 Client Secret')).toHaveValue('');
    await expect(page.getByLabel('OAuth 2.0 Refresh Token')).toHaveValue('');
    await expect(page.getByText('OAuth 2.0 Credentials Saved')).toBeVisible();

    const adminSess = await loginApi(request, 'admin@aspirea.test', 'AdminPass!2026');
    const getSettingsRes = await request.get(`${API_BASE}/api/admin/email-settings`, {
      headers: { cookie: adminSess.cookieHeader },
    });
    const settingsText = await getSettingsRes.text();
    expect(settingsText).not.toContain(oauthClientSecretSentinel);
    expect(settingsText).not.toContain(oauthRefreshSentinel);
    expect(settingsText).not.toContain('encryptedSecrets');

    // Test SMTP Connection via OAuth 2.0
    await page.getByRole('button', { name: 'Test SMTP Connection' }).click();
    await expect(page.locator('.cms-notice')).toContainText('SMTP Check Passed');

    // Send Test Email
    await page.getByLabel('Test Email Recipient').fill('qa-verify@aspirea.in');
    await page.getByRole('button', { name: 'Send Test Email' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Test email sent cleanly to qa-verify@aspirea.in');

    // Also verify Gmail App Password mode works & secrets remain write-only
    const appPwSentinel = 'abcd efgh ijkl mnop';
    await page.getByRole('radio', { name: /Gmail App Password/i }).check();
    await page.getByLabel(/Gmail App Password \(16 characters\)/i).fill(appPwSentinel);
    await page.getByRole('button', { name: 'Save Email Settings' }).click();
    await expect(page.locator('.cms-notice')).toContainText('saved securely');
    await expect(page.getByText('App Password Saved')).toBeVisible();
    await expect(page.getByLabel(/Gmail App Password \(16 characters\)/i)).toHaveValue('');

    await page.getByRole('button', { name: 'Test SMTP Connection' }).click();
    await expect(page.locator('.cms-notice')).toContainText('APP_PASSWORD');

    await page.getByLabel('Test Email Recipient').fill('app-pw-verify@aspirea.in');
    await page.getByRole('button', { name: 'Send Test Email' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Test email sent cleanly to app-pw-verify@aspirea.in');

    // Negative OAuth test: invalid refresh token reports failure without exposing secret
    await page.getByRole('radio', { name: /Gmail OAuth 2\.0/i }).check();
    await page.getByLabel('OAuth 2.0 Refresh Token').fill('bad-refresh-token-trigger');
    await page.getByRole('button', { name: 'Test SMTP Connection' }).click();
    await expect(page.locator('.cms-error')).toContainText('Simulated invalid OAuth refresh token');
    await expect(page.locator('.cms-error')).not.toContainText('bad-refresh-token-trigger');
    await page.getByLabel('OAuth 2.0 Refresh Token').fill('');
    await page.getByRole('button', { name: 'Save Email Settings' }).click();
    await expect(page.locator('.cms-notice')).toContainText('saved securely');

    // Verify Email Templates editor saves cleanly
    await page.getByRole('button', { name: 'Email Templates' }).click();
    await expect(page.getByRole('heading', { name: 'Admin Enquiry Notification' })).toBeVisible();
    await page.getByRole('button', { name: 'Save Customer Enquiry Acknowledgement' }).click();
    await expect(page.locator('.cms-notice')).toContainText('updated');

    // Mobile responsive check on Email Configuration
    await page.getByRole('button', { name: 'Email Configuration' }).nth(1).click();
    await page.setViewportSize({ width: 390, height: 844 });
    const emailMobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(emailMobileOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 850 });

    // Verify Delivery Logs UI displays both SMTP_CHECK and TEST_EMAIL records
    await page.getByRole('button', { name: 'View Email Delivery Logs' }).click();
    await expect(page.getByRole('heading', { name: 'Email Delivery Logs' })).toBeVisible();
    await expect(page.locator('table')).toContainText('qa-verify@aspirea.in');
    await expect(page.locator('table')).not.toContainText(oauthClientSecretSentinel);
    await expect(page.locator('table')).not.toContainText(oauthRefreshSentinel);
    await expect(page.locator('table')).not.toContainText('abcdefgh');

    // 3. Visitor submits Contact Us enquiry -> backend enforces Email OTP (no phone OTP), saves mobile_number + country_code + email_verified in D1, emails receivers
    // First confirm backend rejects unverified enquiry submission when Email OTP is enabled
    const unverifiedRes = await request.post(`${API_BASE}/api/public/enquiries`, {
      data: {
        fullName: 'Bypass Attempt',
        email: 'bypass@example.com',
        countryCode: '+91',
        mobileNumber: '9876543299',
        message: 'Trying to skip email OTP verification.',
        source: 'CONTACT_US',
        consent: true,
      },
    });
    expect(unverifiedRes.status()).toBe(400);

    await resetRelay();
    const visitorPage = await page.context().browser()!.newPage();
    await visitorPage.setViewportSize({ width: 1280, height: 850 });
    await visitorPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/contact`);

    const contactForm = visitorPage.locator('main form.form');
    await contactForm.locator('input[name="fullName"]').fill('Meera Nair');
    await contactForm.locator('input[name="email"]').fill('meera.nair@clientcorp.in');
    await verifyEmailOtpViaRelay(contactForm, 'meera.nair@clientcorp.in');
    await contactForm.locator('input[name="phone"]').fill('9876543211');
    await contactForm.locator('input[name="company"]').fill('ClientCorp India');
    await contactForm.locator('textarea[name="message"]').fill('Requesting complete turnkey interior design for a 4,000 sq.ft. office.');
    await contactForm.locator('input[name="consent"]').check();
    await contactForm.getByRole('button', { name: /Submit enquiry/i }).click();
    await expect(contactForm.locator('.form-success')).toContainText('Enquiry saved');
    await expect(contactForm.locator('.form-success')).toContainText('notified by email');

    const relayAfterContact = await inspectRelay();
    // 1 OTP email + 1 Admin notification + 1 Customer auto-reply = 3 emails total
    const contactNotificationEmails = relayAfterContact.sentEmails.filter((m) => !m.subject.includes('Email Verification OTP'));
    expect(contactNotificationEmails.length).toBe(2);
    const adminMail = contactNotificationEmails.find((m) => m.to.includes('primary-inbox@aspirea.in'))!;
    const customerMail = contactNotificationEmails.find((m) => m.to.includes('meera.nair@clientcorp.in'))!;
    expect(adminMail).toBeTruthy();
    expect(customerMail).toBeTruthy();
    expect(adminMail.authMode).toBe('OAUTH2');
    expect(adminMail.senderEmail).toBe('notifications@aspirea.in');
    expect(adminMail.to).toEqual(['primary-inbox@aspirea.in', 'projects-team@aspirea.in', 'design-desk@aspirea.in']);
    expect(adminMail.cc).toEqual(['director@aspirea.in']);
    expect(adminMail.bcc).toEqual(['secret-bcc@aspirea.in']);
    expect(adminMail.envelopeRecipients).toContain('secret-bcc@aspirea.in');
    // Verify BCC header is NOT leaked in MIME headers sent on wire
    const mimeHeaderBlock = adminMail.rawMime.split('\r\n\r\n')[0];
    expect(mimeHeaderBlock).not.toMatch(/^Bcc:/im);
    expect(adminMail.replyTo).toBe('meera.nair@clientcorp.in');
    expect(customerMail.replyTo).toBe('support@aspirea.in');
    expect(customerMail.subject).toContain('ENQ-');

    // 4. Visitor submits Consultation Modal ("Let's talk") + Dynamic Receiver Change Without Redeploy
    await page.getByRole('button', { name: 'Email Configuration' }).nth(1).click();
    await page.getByLabel('Receiver Email (Primary Admin Inbox)').fill('dynamic-updated@aspirea.in');
    await page.getByRole('button', { name: 'Save Email Settings' }).click();
    await expect(page.locator('.cms-notice')).toContainText('saved securely');

    await resetRelay();
    await visitorPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/`);
    await visitorPage.getByRole('button', { name: /Let’s talk/i }).click();
    const dialog = visitorPage.getByRole('dialog');
    await dialog.locator('input[name="fullName"]').fill('Karan Kapoor');
    await dialog.locator('input[name="email"]').fill('karan@studio.in');
    await verifyEmailOtpViaRelay(dialog, 'karan@studio.in');
    // Test International (+44 UK) leading-zero phone number preservation as TEXT!
    await dialog.locator('select[name="countryCode"]').selectOption('+44');
    await dialog.locator('input[name="phone"]').fill('07911123456');
    await dialog.locator('textarea[name="message"]').fill('Would like to book an architecture consultation for a residential villa.');
    await dialog.locator('input[name="consent"]').check();
    await dialog.getByRole('button', { name: /Submit enquiry/i }).click();
    await expect(dialog.locator('.form-success')).toContainText('Enquiry saved');
    await dialog.getByRole('button', { name: 'Close consultation form' }).click();

    const relayAfterModal = await inspectRelay();
    const dynamicMail = relayAfterModal.sentEmails.find((m) => m.to.includes('dynamic-updated@aspirea.in'));
    expect(dynamicMail).toBeTruthy();
    expect(dynamicMail!.replyTo).toBe('karan@studio.in');

    // 4a-bis. Careers application with attached PDF résumé uses the SAME email configuration and attaches file to MIME email
    await resetRelay();
    await visitorPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/careers`);
    const careerForm = visitorPage.locator('#application-form');
    await expect(careerForm.locator('input[name="phone"]')).toHaveAttribute('placeholder', '10-digit mobile number');
    await careerForm.locator('input[name="fullName"]').fill('Meera Career Candidate');
    await careerForm.locator('input[name="email"]').fill('meera.career@clientcorp.in');
    await verifyEmailOtpViaRelay(careerForm, 'meera.career@clientcorp.in');
    await careerForm.locator('input[name="phone"]').fill('9876543218');
    await careerForm.locator('input[type="file"]').setInputFiles({
      name: 'meera-resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
    });
    await careerForm.locator('textarea[name="note"]').fill('Applying with attached architecture résumé and portfolio summary.');
    await careerForm.locator('input[name="consent"]').check();
    await careerForm.getByRole('button', { name: /Submit application/i }).click();
    await expect(careerForm.locator('.form-success')).toContainText('Enquiry saved');

    const relayAfterCareer = await inspectRelay();
    const careerAdminMail = relayAfterCareer.sentEmails.find((m) => m.to.includes('dynamic-updated@aspirea.in'));
    expect(careerAdminMail).toBeTruthy();
    expect(careerAdminMail!.replyTo).toBe('meera.career@clientcorp.in');
    expect(careerAdminMail!.attachments).toEqual([
      expect.objectContaining({ filename: 'meera-resume.pdf', contentType: 'application/pdf' }),
    ]);
    expect(careerAdminMail!.rawMime).toContain('multipart/mixed');
    expect(careerAdminMail!.rawMime).toContain('filename="meera-resume.pdf"');

    // 4b. Interior Cost Calculator quotation request persists in D1 with verified Email OTP & mobile number
    await visitorPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/interior-cost-calculator`);
    const quoteForm = visitorPage.locator('form.calc-request');
    await quoteForm.locator('input[name="name"]').fill('Rohan Verma');
    await quoteForm.locator('input[name="mobile"]').fill('9876543219');
    await quoteForm.locator('input[name="email"]').fill('rohan.verma@example.com');
    await verifyEmailOtpViaRelay(quoteForm, 'rohan.verma@example.com');
    await quoteForm.getByRole('button', { name: /Request Detailed Quotation/i }).click();
    await expect(visitorPage.locator('.calc-cta-band .form-success')).toContainText('Reference: ENQ-');

    // 5. Email Delivery Failure Handling -> Verify Email OTP first -> simulate SMTP failure -> Enquiry still saved -> Admin retries cleanly
    await visitorPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/contact`);
    const failForm = visitorPage.locator('main form.form');
    await failForm.locator('input[name="fullName"]').fill('Devika Sen');
    await failForm.locator('input[name="email"]').fill('devika.sen@example.com');
    await verifyEmailOtpViaRelay(failForm, 'devika.sen@example.com');
    await failForm.locator('input[name="phone"]').fill('9876543213');
    await failForm.locator('textarea[name="message"]').fill('Need a renovation timeline and EPC cost estimate for Salt Lake site.');
    await failForm.locator('input[name="consent"]').check();
    await setRelayFail(true);
    await failForm.getByRole('button', { name: /Submit enquiry/i }).click();
    // Enquiry still succeeds & NEVER exposes SMTP failure secrets
    await expect(failForm.locator('.form-success')).toContainText('Enquiry saved');
    await expect(failForm.locator('.form-success')).not.toContainText(oauthRefreshSentinel);

    // Admin sees FAILED notification status, recovers relay, retries notification, assigns to Employee & exports CSV
    await setRelayFail(false);
    await sidebar.getByRole('button', { name: 'Enquiries' }).click();
    await expect(page.getByRole('heading', { name: 'Website Enquiries Management' })).toBeVisible();
    const devikaRow = page.locator('.enquiry-card-grid article', { hasText: 'Devika Sen' });
    await expect(devikaRow).toContainText('Admin: FAILED');
    await devikaRow.getByRole('button', { name: 'Retry Email' }).click();
    await expect(page.locator('.cms-notice')).toContainText('Email delivery succeeded');
    await expect(devikaRow).toContainText('Admin: SENT');

    // Verify Cost Calculator quote saved cleanly & filterable in Enquiries UI
    await page.getByLabel('Filter enquiry source').selectOption('COST_CALCULATOR');
    await expect(page.locator('.enquiry-card-grid')).toContainText('Rohan Verma');
    await page.getByLabel('Filter enquiry source').selectOption('ALL');

    // Verify Search by Mobile Number (preserving UK leading zero 07911123456 & +44 country code & Email Verified badge!)
    const enqSearch = page.getByLabel('Search enquiries');
    await enqSearch.fill('07911123456');
    const karanRow = page.locator('.enquiry-card-grid article', { hasText: 'Karan Kapoor' });
    await expect(karanRow).toContainText('+44');
    await expect(karanRow).toContainText('07911123456');
    await expect(karanRow).toContainText('Email Verified');
    await enqSearch.fill('');

    // Verify Enquiry Date range filter
    const todayIso = new Date().toISOString().slice(0, 10);
    await page.getByLabel('Filter from date').fill(todayIso);
    await page.getByLabel('Filter to date').fill(todayIso);
    await expect(page.locator('.enquiry-card-grid')).toContainText('Meera Nair');
    await page.getByRole('button', { name: 'Clear Dates' }).click();

    // Mobile responsive check on Enquiries panel
    await page.setViewportSize({ width: 390, height: 844 });
    const enqMobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(enqMobileOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 850 });

    // Open Meera Nair enquiry details -> verify clickable tel: link & Copy Number -> update status & assign to Test Employee
    const meeraRow = page.locator('.enquiry-card-grid article', { hasText: 'Meera Nair' });
    await expect(meeraRow.locator('a[href="tel:+919876543211"]')).toBeVisible();
    await meeraRow.getByRole('button', { name: 'View Details' }).click();
    const detailModal = page.getByRole('dialog');
    await expect(detailModal).toContainText('Email Verified');
    await expect(detailModal).toContainText('+91');
    await expect(detailModal.locator('a[href="tel:+919876543211"]')).toBeVisible();
    await expect(detailModal.getByRole('button', { name: /Copy Number/i })).toBeVisible();
    await detailModal.getByLabel('Enquiry Status').selectOption('IN_PROGRESS');
    await detailModal.getByLabel('Assign Enquiry to Employee').selectOption('user-test-employee');
    await detailModal.getByLabel('Internal Notes').fill('Initial discovery call scheduled with Test Employee.');
    await detailModal.getByRole('button', { name: 'Save Enquiry Update' }).click();
    await expect(page.locator('.cms-notice')).toContainText('updated cleanly');
    await detailModal.getByRole('button', { name: 'Close' }).click();
    await expect(meeraRow).toContainText('Test Employee');

    // Open Careers application row -> verify attached résumé and download from R2
    const careerRow = page.locator('.enquiry-card-grid article', { hasText: 'Meera Career Candidate' });
    await careerRow.getByRole('button', { name: 'View Details' }).click();
    const careerDetailModal = page.getByRole('dialog');
    await expect(careerDetailModal).toContainText('meera-resume.pdf');
    const [resumeDownload] = await Promise.all([
      page.waitForEvent('download'),
      careerDetailModal.getByRole('button', { name: 'Download Résumé' }).click(),
    ]);
    expect(resumeDownload.suggestedFilename()).toBe('meera-resume.pdf');
    await careerDetailModal.getByRole('button', { name: 'Close' }).click();

    // Export CSV
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export Enquiries CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^aspirea-enquiries-\d{8}-\d{6}\d{3}Z\.csv$/);

    // 6. Employee login: strictly sees ONLY assigned enquiry (Meera Nair), NEVER sees Devika Sen or Email Configuration
    await page.getByRole('button', { name: 'Sign out' }).click();
    await visitorPage.close();

    await page.goto('/cmsaspirea');
    await page.locator('input[name="email"]').fill('employee@aspirea.test');
    await page.locator('input[name="password"]').fill('Employee!2026');
    await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
    const empSidebar = page.getByRole('complementary', { name: 'CMS Navigation' });
    await expect(empSidebar.getByRole('button', { name: 'Email Configuration' })).toHaveCount(0);
    await expect(empSidebar.getByRole('button', { name: 'System Settings' })).toHaveCount(0);

    await empSidebar.getByRole('button', { name: 'Assigned Enquiries' }).click();
    await expect(page.getByRole('heading', { name: 'My Assigned Enquiries' })).toBeVisible();
    const empMeeraRow = page.locator('.enquiry-card-grid article', { hasText: 'Meera Nair' });
    await expect(empMeeraRow).toContainText('9876543211');
    await expect(empMeeraRow).toContainText('meera.nair@clientcorp.in');
    await expect(empMeeraRow.locator('a[href="tel:+919876543211"]')).toBeVisible();
    await expect(page.locator('.enquiry-card-grid')).not.toContainText('Devika Sen');
    await expect(page.getByRole('button', { name: 'Export Enquiries CSV' })).toHaveCount(0);

    // Employee can also view Details + Mobile Number & Copy button on assigned enquiry
    await empMeeraRow.getByRole('button', { name: 'View Details' }).click();
    const empModal = page.getByRole('dialog');
    await expect(empModal).toContainText('9876543211');
    await expect(empModal.getByRole('button', { name: /Copy Number/i })).toBeVisible();
    await empModal.getByRole('button', { name: 'Close' }).click();

    // Test Admin toggle for emailOtpEnabled (off -> submits without Email OTP, then restored back to on!)
    const disableOtpRes = await request.put(`${API_BASE}/api/admin/email-settings`, {
      headers: { cookie: adminSess.cookieHeader, 'x-csrf-token': adminSess.csrfToken },
      data: { emailOtpEnabled: false },
    });
    expect(disableOtpRes.status()).toBe(200);
    const noOtpEnqRes = await request.post(`${API_BASE}/api/public/enquiries`, {
      data: {
        fullName: 'International Lead',
        email: 'intl@example.com',
        countryCode: '+971',
        mobileNumber: '0501234567',
        message: 'Testing optional Email OTP toggle and leading zero preservation.',
        source: 'CONTACT_US',
        consent: true,
      },
    });
    expect(noOtpEnqRes.status()).toBe(201);
    const intlCheck = (await (
      await request.get(`${API_BASE}/api/admin/enquiries?q=0501234567`, {
        headers: { cookie: adminSess.cookieHeader },
      })
    ).json()) as { enquiries: Array<{ countryCode?: string; mobileNumber?: string; emailVerified?: boolean }> };
    expect(intlCheck.enquiries[0]?.countryCode).toBe('+971');
    expect(intlCheck.enquiries[0]?.mobileNumber).toBe('0501234567');
    expect(intlCheck.enquiries[0]?.emailVerified).toBe(false);
    const restoreOtpRes = await request.put(`${API_BASE}/api/admin/email-settings`, {
      headers: { cookie: adminSess.cookieHeader, 'x-csrf-token': adminSess.csrfToken },
      data: { emailOtpEnabled: true },
    });
    expect(restoreOtpRes.status()).toBe(200);

    // Employee updates assigned enquiry status -> works; querying Devika's enquiry via API -> 403
    const devikaList = (await (
      await request.get(`${API_BASE}/api/admin/enquiries?q=Devika`, { headers: { cookie: adminSess.cookieHeader } })
    ).json()) as { enquiries: Array<{ id: string }> };
    expect(devikaList.enquiries.length).toBeGreaterThan(0);
    const empAfterLogin = await loginApi(request, 'employee@aspirea.test', 'Employee!2026');
    expect(
      (
        await request.get(`${API_BASE}/api/admin/enquiries/${devikaList.enquiries[0].id}`, {
          headers: { cookie: empAfterLogin.cookieHeader },
        })
      ).status(),
    ).toBe(403);

    // 7. Sub-Admin explicit delegation check (preserving existing grants)
    const beforeSubPerms = (await (
      await request.get(`${API_BASE}/api/admin/users/user-test-subadmin/permissions`, {
        headers: { cookie: adminSess.cookieHeader },
      })
    ).json()) as { modules: string[]; blogPermissions: string[] };

    const setSubPerms = await request.put(`${API_BASE}/api/admin/users/user-test-subadmin/permissions`, {
      headers: { cookie: adminSess.cookieHeader, 'x-csrf-token': adminSess.csrfToken },
      data: {
        modules: [...new Set([...beforeSubPerms.modules, 'module.dashboard', 'module.enquiries'])],
        blogPermissions: beforeSubPerms.blogPermissions,
        emailEnquiryPermissions: ['enquiries.view'],
      },
    });
    expect(setSubPerms.status()).toBe(200);

    expect(
      (
        await request.get(`${API_BASE}/api/admin/enquiries`, {
          headers: { cookie: subSess.cookieHeader },
        })
      ).status(),
    ).toBe(200);
    // Sub-Admin with only enquiries.view still cannot retry emails or edit Email Configuration
    expect(
      (
        await request.post(`${API_BASE}/api/admin/enquiries/${devikaList.enquiries[0].id}/retry-email`, {
          headers: { cookie: subSess.cookieHeader, 'x-csrf-token': subSess.csrfToken },
          data: {},
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(`${API_BASE}/api/admin/email-settings`, {
          headers: { cookie: subSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);

    // Granting module.email_settings + email.settings.manage allows granted Sub-Admin; revoking restricts again
    const grantSubEmail = await request.put(`${API_BASE}/api/admin/users/user-test-subadmin/permissions`, {
      headers: { cookie: adminSess.cookieHeader, 'x-csrf-token': adminSess.csrfToken },
      data: {
        modules: [...new Set([...beforeSubPerms.modules, 'module.dashboard', 'module.enquiries', 'module.email_settings'])],
        blogPermissions: beforeSubPerms.blogPermissions,
        emailEnquiryPermissions: ['enquiries.view', 'email.settings.manage'],
      },
    });
    expect(grantSubEmail.status()).toBe(200);
    expect(
      (
        await request.get(`${API_BASE}/api/admin/email-settings`, {
          headers: { cookie: subSess.cookieHeader },
        })
      ).status(),
    ).toBe(200);

    // Restore original Sub-Admin modules so subsequent RBAC specs see clean state
    await request.put(`${API_BASE}/api/admin/users/user-test-subadmin/permissions`, {
      headers: { cookie: adminSess.cookieHeader, 'x-csrf-token': adminSess.csrfToken },
      data: {
        modules: beforeSubPerms.modules,
        blogPermissions: beforeSubPerms.blogPermissions,
        emailEnquiryPermissions: [],
      },
    });
    expect(
      (
        await request.get(`${API_BASE}/api/admin/email-settings`, {
          headers: { cookie: subSess.cookieHeader },
        })
      ).status(),
    ).toBe(403);

    // 8. Audit & Application logs never contain SMTP/OAuth secrets
    const auditRes = await request.get(`${API_BASE}/api/admin/audit?page=1&pageSize=100`, {
      headers: { cookie: adminSess.cookieHeader },
    });
    const auditText = await auditRes.text();
    expect(auditText).not.toContain(oauthClientSecretSentinel);
    expect(auditText).not.toContain(oauthRefreshSentinel);
    expect(auditText).not.toContain('abcdefgh');

    // 9. Auth Security Policies: DB 10-min Idle Timeout + 90-day Password Auto-Expiry + Email Password Reset Link
    const settingsRes = await request.get(`${API_BASE}/api/admin/settings`, {
      headers: { cookie: adminSess.cookieHeader },
    });
    expect(settingsRes.status()).toBe(200);
    const settingsJson = (await settingsRes.json()) as {
      settings: { sessionIdleTimeoutMinutes: number; passwordExpiryDays: number };
    };
    expect(settingsJson.settings.sessionIdleTimeoutMinutes).toBe(10);
    expect(settingsJson.settings.passwordExpiryDays).toBe(90);

    // 9a. Forgot Password sends real reset link email -> user opens link -> saves new password -> next login uses new password
    await resetRelay();
    const resetPage = await page.context().browser()!.newPage();
    try {
      await resetPage.setViewportSize({ width: 1280, height: 850 });
      await resetPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/cmsaspirea/`);
      await expect(resetPage.getByRole('button', { name: 'Reset Password', exact: true })).toHaveCount(0);
      await resetPage.getByRole('button', { name: /Forgot password\?/i }).click();
      await resetPage.locator('input[name="email"]').fill('employee@aspirea.test');
      await resetPage.getByRole('button', { name: /Send Reset Link/i }).click();
      await expect(resetPage.locator('.cms-notice')).toContainText('password reset link has been sent');

      let resetHref = '';
      await expect
        .poll(async () => {
          const relay = await inspectRelay();
          const resetMail = [...relay.sentEmails]
            .reverse()
            .find((m) => m.to.includes('employee@aspirea.test') && m.subject.includes('Reset Your ASPIREA CMS Password'));
          const match = resetMail?.textBody.match(/https?:\/\/[^\s]+\/\?resetToken=[A-Za-z0-9_%-]+/);
          resetHref = match?.[0] ?? '';
          return resetHref;
        })
        .toContain('?resetToken=');

      await resetPage.goto(resetHref);
      await expect(resetPage.getByRole('heading', { name: /Create a new password/i })).toBeVisible();
      await expect(resetPage.locator('input[name="token"]')).toHaveCount(0);
      await resetPage.locator('input[name="password"]').fill('EmployeeNew!2027');
      await resetPage.locator('input[name="confirmPassword"]').fill('EmployeeNew!2027');
      await resetPage.getByRole('button', { name: /Save New Password/i }).click();
      await expect(resetPage.locator('.cms-notice')).toContainText('Password updated cleanly');

      // Old password rejected, new password succeeds
      await resetPage.locator('input[name="email"]').fill('employee@aspirea.test');
      await resetPage.locator('input[name="password"]').fill('Employee!2026');
      await resetPage.locator('form').getByRole('button', { name: 'Sign In' }).click();
      await expect(resetPage.locator('.cms-error')).toContainText('incorrect');

      await resetPage.locator('input[name="password"]').fill('EmployeeNew!2027');
      await resetPage.locator('form').getByRole('button', { name: 'Sign In' }).click();
      await expect(resetPage.getByRole('button', { name: 'Sign out' })).toBeVisible();
      await expect(resetPage.getByText(/Auto sign-out: 10m/i)).toBeVisible();
      await expect(resetPage.getByText(/Password expiry: 90d/i)).toBeVisible();
      await resetPage.close();

      // Verify 9b. 10-minute idle auto sign-out fires cleanly when no mouse/keyboard activity occurs
      const idlePage = await page.context().browser()!.newPage();
      try {
        await idlePage.clock.install();
        await idlePage.setViewportSize({ width: 1280, height: 850 });
        await idlePage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/cmsaspirea/`);
        await idlePage.locator('input[name="email"]').fill('employee@aspirea.test');
        await idlePage.locator('input[name="password"]').fill('EmployeeNew!2027');
        await idlePage.locator('form').getByRole('button', { name: 'Sign In' }).click();
        await expect(idlePage.getByRole('button', { name: 'Sign out' })).toBeVisible();
        await expect(idlePage.getByText(/Auto sign-out: 10m/i)).toBeVisible();
        await expect(idlePage.getByText('Quick Actions')).toBeVisible();
        await idlePage.waitForLoadState('networkidle');
        await idlePage.clock.fastForward('10:02');
        await expect(idlePage.locator('.cms-notice')).toContainText('10 minute(s) of inactivity');
        await expect(idlePage.locator('form').getByRole('button', { name: 'Sign In' })).toBeVisible();
      } finally {
        await idlePage.close().catch(() => undefined);
      }
    } finally {
      await resetPage.close().catch(() => undefined);
      // Restore employee password back to Employee!2026 so subsequent specs remain consistent
      const checkNew = await request.post(`${API_BASE}/api/auth/login`, {
        data: { email: 'employee@aspirea.test', password: 'EmployeeNew!2027' },
      });
      if (checkNew.status() === 200) {
        const body = (await checkNew.json()) as { csrfToken: string };
        const cookieHeader = checkNew
          .headersArray()
          .filter((h) => h.name.toLowerCase() === 'set-cookie')
          .map((h) => h.value.split(';')[0])
          .join('; ');
        const restoreEmpPw = await request.patch(`${API_BASE}/api/admin/profile`, {
          headers: { cookie: cookieHeader, 'x-csrf-token': body.csrfToken },
          data: { currentPassword: 'EmployeeNew!2027', newPassword: 'Employee!2026' },
        });
        expect(restoreEmpPw.status()).toBe(200);
      }
    }

    // 9c. 90-day (3-month) Password Auto-Expiry rejects old password and updates smoothly via AuthPortal
    const expPage = await page.context().browser()!.newPage();
    await expPage.setViewportSize({ width: 1280, height: 850 });
    await expPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/cmsaspirea/`);
    await expPage.locator('input[name="email"]').fill('expired@aspirea.test');
    await expPage.locator('input[name="password"]').fill('ExpiredPass!2025');
    await expPage.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(expPage.getByRole('heading', { name: /Update expired password/i })).toBeVisible();
    await expPage.locator('input[name="newPassword"]').fill('ExpiredNew!2027');
    await expPage.locator('input[name="confirmPassword"]').fill('ExpiredNew!2027');
    await expPage.getByRole('button', { name: /Save New Password/i }).click();
    await expect(expPage.locator('.cms-notice')).toContainText('Password updated cleanly');
    await expPage.locator('input[name="email"]').fill('expired@aspirea.test');
    await expPage.locator('input[name="password"]').fill('ExpiredNew!2027');
    await expPage.locator('form').getByRole('button', { name: 'Sign In' }).click();
    await expect(expPage.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expPage.close();

    // 9d. qa-admin@test.local has auto sign-out and password expiry disabled in DB, and badge shows ADMIN only
    const qaPage = await page.context().browser()!.newPage();
    try {
      await qaPage.clock.install();
      await qaPage.setViewportSize({ width: 1280, height: 850 });
      await qaPage.goto(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100'}/admin/`);
      await qaPage.locator('input[name="email"]').fill('qa-admin@test.local');
      await qaPage.locator('input[name="password"]').fill('QaAdmin!2026');
      await qaPage.locator('form').getByRole('button', { name: 'Sign In' }).click();

      // Succeeds despite 95-day old passwordChangedAt, shows ADMIN (not GENERIC ADMIN), and shows Off for both policies
      await expect(qaPage.getByRole('heading', { name: 'Main Admin Console' })).toBeVisible();
      await expect(qaPage.getByText('GENERIC ADMIN')).toHaveCount(0);
      await expect(qaPage.getByText('ADMIN', { exact: true }).first()).toBeVisible();
      await expect(qaPage.getByText(/Auto sign-out: Off · Password expiry: Off/i)).toBeVisible();

      // Even after 10+ minutes of inactivity, qa-admin@test.local remains signed in
      await qaPage.waitForLoadState('networkidle');
      await qaPage.clock.fastForward('10:02');
      await expect(qaPage.getByRole('button', { name: 'Sign out' })).toBeVisible();

      // Employee Management shows ADMIN role badge and DB exemption indicator
      await qaPage.locator('aside.cms-sidebar-panel').getByRole('button', { name: 'Employee Management' }).click();
      const qaRow = qaPage.locator('tr', { hasText: 'qa-admin@test.local' });
      await expect(qaRow).toBeVisible();
      await expect(qaRow).toContainText('ADMIN');
      await expect(qaRow).not.toContainText('GENERIC ADMIN');
      await expect(qaRow).toContainText('No auto sign-out · No password expiry');
    } finally {
      await qaPage.close().catch(() => undefined);
    }
  });
});
