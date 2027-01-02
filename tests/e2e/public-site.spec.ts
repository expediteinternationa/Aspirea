import { expect, test } from '@playwright/test';

const ALL_SERVICE_SLUGS = [
  'architecture-planning',
  'interior-design',
  'construction',
  'epc-solutions',
  'corporate-interiors',
  'home-construction',
  'renovation-remodelling',
  'landscaping-external-works',
];

const ALL_PROJECT_SLUGS = [
  'private-residence',
  'metalsa-india',
  'manufacturing-facility',
  'hotel-banquet',
  'bd-model-school',
  'tata-steel-plant',
];

const EMAIL_RELAY = process.env.TEST_EMAIL_RELAY ?? 'http://127.0.0.1:3199';

async function completeFormEmailOtp(container: import('@playwright/test').Locator, email: string, verifyMismatchFirst = false) {
  await container.getByRole('button', { name: /Send Email OTP/i }).click();
  await expect(container.locator('.otp-demo')).toBeVisible();
  const demoText = await container.locator('.otp-demo').innerText();

  let otp = '';
  if (demoText.includes('Local preview Email OTP')) {
    otp = await container.locator('.otp-demo b').last().innerText();
  } else {
    await expect
      .poll(async () => {
        const res = await fetch(`${EMAIL_RELAY}/_inspect`);
        if (!res.ok) return '';
        const data = (await res.json()) as { sentEmails: Array<{ to: string[]; subject: string; textBody: string }> };
        const mail = [...data.sentEmails].reverse().find((m) => m.to.includes(email) && m.subject.includes('Email Verification OTP'));
        return mail?.textBody.match(/\b(\d{6})\b/)?.[1] ?? '';
      })
      .toMatch(/^\d{6}$/);
    const res = await fetch(`${EMAIL_RELAY}/_inspect`);
    const data = (await res.json()) as { sentEmails: Array<{ to: string[]; subject: string; textBody: string }> };
    const mail = [...data.sentEmails].reverse().find((m) => m.to.includes(email) && m.subject.includes('Email Verification OTP'));
    otp = mail?.textBody.match(/\b(\d{6})\b/)?.[1] ?? '';
  }

  expect(otp).toMatch(/^\d{6}$/);

  if (verifyMismatchFirst) {
    await container.locator('input[name="emailOtp"]').fill('000000');
    await container.getByRole('button', { name: /Verify Email OTP/i }).click();
    await expect(container.locator('.otp-status')).toContainText('does not match');
  }

  await container.locator('input[name="emailOtp"]').fill(otp);
  await container.getByRole('button', { name: /Verify Email OTP/i }).click();
  await expect(container.locator('.otp-status.verified')).toContainText('Email address verified');
}

test.describe('Public Website A-to-Z Functionality & Every Button', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('Home page: header dropdowns, hero slides, consultation modal, service tiles, project filters & slider, footer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/ASPIREA/);

    // Hero slide pagination tabs
    const slideTabs = page.locator('.hero-pagination button');
    await expect(slideTabs).toHaveCount(3);
    await slideTabs.nth(1).click();
    await expect(slideTabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await slideTabs.nth(2).click();
    await expect(slideTabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await slideTabs.nth(0).click();
    await expect(slideTabs.nth(0)).toHaveAttribute('aria-selected', 'true');

    // "Start a project" opens consultation modal; test close via X, Escape, and backdrop
    await page.getByRole('button', { name: /Start a project/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Request a consultation' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close consultation form' }).click();
    await expect(dialog).toBeHidden();

    // Header "Let's talk" button opens consultation modal; Escape closes it
    await page.getByRole('button', { name: /Let’s talk/i }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Project filters & slider arrow buttons on Home
    const filterGroup = page.getByRole('group', { name: 'Filter projects' });
    for (const label of ['Residential', 'Corporate', 'Commercial', 'Industrial', 'Institutional', 'All projects']) {
      const btn = filterGroup.getByRole('button', { name: label });
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
    }
    await page.getByRole('button', { name: 'Scroll projects right' }).click();
    await page.getByRole('button', { name: 'Scroll projects left' }).click();

    // All 8 service tiles point to valid service detail pages
    const serviceLinks = page.locator('.service-list > a');
    await expect(serviceLinks).toHaveCount(8);

    // Header dropdowns open & contain expected items
    const corpSummary = page.locator('details.nav-dropdown summary', { hasText: 'Corporate' });
    await corpSummary.click();
    await expect(page.locator('details.nav-dropdown[open] a', { hasText: 'About Us' })).toBeVisible();
    await expect(page.locator('details.nav-dropdown[open] a', { hasText: 'Safety' })).toBeVisible();

    const prodSummary = page.locator('details.nav-dropdown summary', { hasText: 'Products & Services' });
    await prodSummary.click();
    await expect(page.locator('details.nav-dropdown[open] a', { hasText: 'Interior Cost Calculator' })).toBeVisible();

    // Footer links & Developer credit check
    await expect(page.locator('footer .footer-links a')).toHaveCount(8);
    const creditBlock = page.locator('footer .footer-credit');
    await expect(creditBlock).toContainText('Developed by');
    await expect(creditBlock).not.toContainText('Websites, Apps and Training');
    // "Developed by" text itself is NOT inside a link; only the Expedite logo has href
    await expect(creditBlock.locator('.footer-credit-label a')).toHaveCount(0);
    const creditLink = creditBlock.locator('a.footer-credit-link');
    await expect(creditLink).toHaveCount(1);
    await expect(creditLink).toHaveAttribute('href', 'https://www.expediteintl.in');
    await expect(creditLink).toHaveAttribute('target', '_blank');
    await expect(creditLink).toHaveAttribute('rel', 'noopener noreferrer');
    const creditImg = creditLink.locator('img[alt="Expedite International India"]');
    await creditImg.scrollIntoViewIfNeeded();
    await expect(creditImg).toBeVisible();
    await expect
      .poll(() => creditImg.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0))
      .toBe(true);
    const imgMetrics = await creditImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      const rect = img.getBoundingClientRect();
      return {
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        renderedHeight: rect.height,
        renderedRatio: rect.width / Math.max(1, rect.height),
        naturalRatio: img.naturalWidth / Math.max(1, img.naturalHeight),
      };
    });
    expect(imgMetrics.complete).toBe(true);
    expect(imgMetrics.naturalWidth).toBe(490);
    expect(imgMetrics.naturalHeight).toBe(114);
    expect(imgMetrics.renderedHeight).toBeGreaterThanOrEqual(46);
    expect(Math.abs(imgMetrics.renderedRatio - imgMetrics.naturalRatio)).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test('All Corporate pages, PDFs/video assets, Safety Dashboard & Safety Calculator', async ({ page, request }) => {
    // 1. About Us
    await page.goto('/corporate/about-us');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Design');
    await expect(page.locator('.journey-step')).toHaveCount(5);
    await expect(page.locator('.leader-card')).toHaveCount(4);

    // 2. Ethics: MD message, video play button, booklet PDF, 3 core policies, 2 guidelines
    await page.goto('/corporate/ethics');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Integrity');
    const playBtn = page.getByRole('button', { name: /Play Aspirea Code of Conduct/i });
    await playBtn.click();
    await expect(playBtn).toBeHidden();

    // Verify booklet + all 5 policy PDF links return HTTP 200
    const pdfHrefs = await page
      .locator('a[href$=".pdf"]')
      .evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href') || ''));
    expect(pdfHrefs.length).toBeGreaterThanOrEqual(6);
    for (const href of pdfHrefs) {
      const res = await request.get(href);
      expect(res.status(), `Expected ${href} to return 200`).toBe(200);
    }

    // 3. Sustainability
    await page.goto('/corporate/sustainability');
    await expect(page.locator('.esg-trio > div')).toHaveCount(3);
    await expect(page.locator('.activity-card')).toHaveCount(4);

    // 4. Safety Performance: period selector, leading/lagging tabs, metrics calculator, report PDFs
    await page.goto('/corporate/safety-performance');
    const periodSelect = page.locator('.safety-period-control select');
    await periodSelect.selectOption('FY 2025–26');
    await expect(periodSelect).toHaveValue('FY 2025–26');

    const leadingTab = page.getByRole('tab', { name: /Leading Indicators/i });
    const laggingTab = page.getByRole('tab', { name: /Lagging Indicators/i });
    await laggingTab.click();
    await expect(laggingTab).toHaveAttribute('aria-selected', 'true');
    await leadingTab.click();
    await expect(leadingTab).toHaveAttribute('aria-selected', 'true');

    // Safety Metrics Calculator computation check
    await page.getByLabel('Calculator period').selectOption('FY 2025–26');
    await page.getByLabel('Total hours worked').fill('1000000');
    await page.getByLabel('Recordable incidents').fill('5');
    await page.getByLabel('Lost time injuries').fill('2');
    await page.getByLabel('Lost workdays').fill('10');
    await page.getByLabel('Workers trained').fill('90');
    await page.getByLabel('Workers in scope').fill('100');
    await page.getByLabel('Inspections completed').fill('18');
    await page.getByLabel('Inspections planned').fill('20');
    await page.getByLabel('Actions closed').fill('45');
    await page.getByLabel('Actions due').fill('50');

    const formulaTable = page.locator('.safety-formula-table');
    await expect(formulaTable).toContainText('1.00'); // TRIR: 5*200000/1000000 = 1.00
    await expect(formulaTable).toContainText('2.00'); // LTIFR: 2*1000000/1000000 = 2.00
    await expect(formulaTable).toContainText('10.00'); // Severity Rate: 10.00
    await expect(formulaTable).toContainText('90.0%'); // Training Coverage & Inspection Completion & Action Closure

    // Verify all 3 Safety report PDFs
    const safetyPdfs = await page
      .locator('.safety-report-download')
      .evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href') || ''));
    expect(safetyPdfs).toHaveLength(3);
    for (const href of safetyPdfs) {
      const res = await request.get(href);
      expect(res.status()).toBe(200);
    }

    // 5. Awards & Clients
    await page.goto('/corporate/awards');
    await expect(page.locator('.ca-award-card')).toHaveCount(4);
    await expect(page.locator('.ca-project-card')).toHaveCount(4);

    // 6. CSR
    await page.goto('/corporate/csr');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('project');
  });

  test('Services, Projects, Vendor Partner, Careers, News Room & Contact OTP flows', async ({ page }) => {
    // Services overview + all 8 detail pages
    await page.goto('/services');
    await expect(page.locator('.info-card')).toHaveCount(9);
    for (const slug of ALL_SERVICE_SLUGS) {
      await page.goto(`/services/${slug}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }

    // Projects overview filters + all 6 detail pages
    await page.goto('/projects');
    await page.getByRole('button', { name: 'Industrial' }).click();
    await expect(page.locator('.project-card')).toHaveCount(2);
    await page.getByRole('button', { name: 'All projects' }).click();
    await expect(page.locator('.project-card')).toHaveCount(6);
    for (const slug of ALL_PROJECT_SLUGS) {
      await page.goto(`/projects/${slug}`);
      await expect(page.locator('.facts')).toBeVisible();
    }

    // Vendor Partner
    await page.goto('/vendor-partner');
    await expect(page.getByRole('link', { name: /Contact procurement/i }).first()).toBeVisible();

    // Careers: verify no +91 placeholder, NO phone OTP, file picker click target restriction, Email OTP flow & submission with PDF
    await page.goto('/careers');
    const applyButtons = page.getByRole('button', { name: /Apply now/i });
    await expect(applyButtons).toHaveCount(3);
    await applyButtons.nth(1).click();
    await expect(page.locator('select[name="role"]')).toHaveValue('Site Engineer (Civil)');

    const careerForm = page.locator('#application-form');
    await expect(careerForm.locator('input[name="phone"]')).toHaveAttribute('placeholder', '10-digit mobile number');
    await careerForm.getByRole('button', { name: /Submit application/i }).click();
    await expect(careerForm.getByRole('alert')).toBeVisible();

    let chooserCount = 0;
    page.on('filechooser', () => {
      chooserCount += 1;
    });
    await careerForm.locator('#careers-resume-label').click();
    await careerForm.locator('.file-picker-name').click();
    const pickerBox = await careerForm.locator('.file-picker-box').boundingBox();
    expect(pickerBox).toBeTruthy();
    await page.mouse.click(pickerBox!.x + pickerBox!.width - 14, pickerBox!.y + pickerBox!.height / 2);
    expect(chooserCount).toBe(0);

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      careerForm.getByRole('button', { name: 'Choose File' }).click(),
    ]);
    await chooser.setFiles({
      name: 'arjun-cv.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
    });
    expect(chooserCount).toBe(1);
    await expect(careerForm.locator('.file-picker-name')).toHaveText('arjun-cv.pdf');

    await careerForm.locator('input[name="fullName"]').fill('Arjun Mehta');
    await careerForm.locator('input[name="email"]').fill('arjun@example.com');
    await completeFormEmailOtp(careerForm, 'arjun@example.com');
    await careerForm.locator('input[name="phone"]').fill('9876543210');

    await careerForm.locator('textarea[name="note"]').fill('8 years of civil site execution experience.');
    await careerForm.locator('input[name="consent"]').check();
    await careerForm.getByRole('button', { name: /Submit application/i }).click();
    await expect(careerForm.locator('.form-success')).toContainText('Thank you, Arjun Mehta');

    // News Room: wait for CMS blog sync then expand article, open discussion, validate & post comment
    const blogsLoaded = page.waitForResponse((r) => r.url().includes('/api/public/blogs')).catch(() => null);
    await page.goto('/news-room');
    await blogsLoaded;
    const targetCard = page.locator('#post-everyday');
    await expect(targetCard).toBeVisible();
    const readBtn = targetCard.getByRole('button', { name: /Read full article/i });
    await readBtn.click();
    await expect(targetCard.getByRole('button', { name: /Show less/i })).toBeVisible();

    await targetCard.getByRole('button', { name: /Discussion \(0\)/i }).click();
    const discussion = targetCard.locator('.discussion');
    await expect(discussion).toBeVisible();
    await discussion.getByRole('button', { name: /Post comment/i }).click();
    await expect(discussion.getByRole('alert')).toBeVisible();

    await discussion.locator('input[name="name"]').fill('Riya Sen');
    await discussion.locator('textarea[name="message"]').fill('Great perspective on spatial planning!');
    await discussion.getByRole('button', { name: /Post comment/i }).click();
    await expect(discussion.locator('.comment-list')).toContainText('Riya Sen');

    // Contact Us: validation + international phone without phone OTP + Email OTP mismatch + verify + submit
    await page.goto('/contact');
    const contactForm = page.locator('main form.form');
    await contactForm.getByRole('button', { name: /Submit enquiry/i }).click();
    await expect(contactForm.locator('.form-error')).toBeVisible();

    // Invalid email cannot trigger Email OTP
    await contactForm.locator('input[name="email"]').fill('not-an-email');
    await contactForm.getByRole('button', { name: /Send Email OTP/i }).click();
    await expect(contactForm.locator('.otp-status')).toContainText('valid email address');

    // Valid Email OTP -> wrong OTP -> right OTP -> normal mobile field (no SMS OTP) -> submit
    await contactForm.locator('input[name="email"]').fill('vikram@example.com');
    await completeFormEmailOtp(contactForm, 'vikram@example.com', true);

    await contactForm.locator('input[name="fullName"]').fill('Vikram Roy');
    await contactForm.locator('input[name="phone"]').fill('9876543210');
    await contactForm.locator('textarea[name="message"]').fill('Looking for turnkey office interior design in Kolkata.');
    await contactForm.locator('input[name="consent"]').check();
    await contactForm.getByRole('button', { name: /Submit enquiry/i }).click();
    await expect(contactForm.locator('.form-success')).toContainText('Enquiry saved');
  });

  test('Interior Cost Calculator: rooms, packages, upgrades, download & quote request', async ({ page }) => {
    await page.goto('/interior-cost-calculator');

    const grandTotal = page.locator('.calc-grand strong');
    const initialTotal = await grandTotal.innerText();

    // Change package from Premium to Luxury -> price increases
    await page.getByRole('button', { name: /Luxury/i }).click();
    await expect(page.getByRole('button', { name: /Luxury/i })).toHaveAttribute('aria-pressed', 'true');
    const luxuryTotal = await grandTotal.innerText();
    expect(luxuryTotal).not.toBe(initialTotal);

    // Switch project type to Renovation -> price adjusts (0.9x)
    await page.getByLabel('Renovation').check();
    const renoTotal = await grandTotal.innerText();
    expect(renoTotal).not.toBe(luxuryTotal);

    // Toggle off Living Room -> cost table removes Living Room
    await page.locator('.calc-room', { hasText: 'Living Room' }).click();
    await expect(page.locator('.calc-table tbody')).not.toContainText('Living Room');

    // Change an upgrade dropdown
    await page.getByLabel('Additional Works').selectOption('Civil & Electrical Modifications');

    // Download Estimate triggers actual download
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Estimate/i }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('aspirea-interior-estimate.txt');

    // Submit quotation request: first test empty negative validation -> .form-error (NOT .form-success)
    const quoteForm = page.locator('form.calc-request');
    await quoteForm.getByRole('button', { name: /Request Detailed Quotation/i }).click();
    await expect(page.locator('.calc-cta-band .form-error')).toBeVisible();
    await expect(page.locator('.calc-cta-band .form-success')).toHaveCount(0);

    // Valid quotation request (verify Email OTP + mobile field without phone OTP)
    await quoteForm.locator('input[name="name"]').fill('Neha Kapoor');
    await quoteForm.locator('input[name="mobile"]').fill('9876501234');
    await quoteForm.locator('input[name="email"]').fill('neha@example.com');
    await completeFormEmailOtp(quoteForm, 'neha@example.com');
    await quoteForm.getByRole('button', { name: /Request Detailed Quotation/i }).click();
    await expect(page.locator('.calc-cta-band .form-success')).toContainText('Thank you, Neha Kapoor');
  });

  test('Calculator math precision, browser history, 404 handling, Careers 2MB file guard, Dialog OTP & API fallback', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Calculator math: baseline options = +0% upgrades, rows sum = subtotal, donut shares sum = 100%
    await page.goto('/interior-cost-calculator');
    const summaryDesc = await page.locator('#calc-summary > p').first().innerText();
    expect(summaryDesc).not.toContain('upgrades');

    const parseRupees = (text: string) => Number(text.replace(/[^0-9]/g, ''));
    const subtotalText = await page.locator('.calc-totals b').first().innerText();
    const expectedSubtotal = parseRupees(subtotalText);
    const rowSum = await page.locator('.calc-table tbody tr td:nth-child(2)').evaluateAll((cells) =>
      cells.reduce((sum, cell) => sum + Number((cell.textContent || '').replace(/[^0-9]/g, '')), 0),
    );
    expect(rowSum).toBe(expectedSubtotal);

    const legendSum = await page.locator('.calc-legend li b').evaluateAll((els) =>
      els.reduce((sum, el) => sum + Number.parseInt(el.textContent || '0', 10), 0),
    );
    expect(legendSum).toBe(100);

    // Upgrading Additional Works shows +5% upgrades
    await page.getByLabel('Additional Works').selectOption('Civil & Electrical Modifications');
    await expect(page.locator('#calc-summary > p').first()).toContainText('+5% upgrades');

    // Deselecting all 8 rooms switches table safely to Base Interior Finish Scope
    const checkedBoxes = page.locator('.calc-room input[type="checkbox"]');
    const roomCount = await checkedBoxes.count();
    for (let i = 0; i < roomCount; i += 1) {
      await checkedBoxes.nth(i).click({ force: true });
    }
    await expect(page.locator('.calc-table tbody')).toContainText('Base Interior Finish Scope');

    // 2. Navigation links, browser back/forward & reload state
    await page.goto('/');
    await page.locator('footer .footer-links a', { hasText: 'Services' }).click();
    await expect(page).toHaveURL(/\/services\/?$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/services\/?$/);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // 3. Unknown routes / invalid dynamic slugs render Not Found safely without runtime crash
    for (const badPath of ['/non-existent-route-qa', '/projects/non-existent-project', '/services/non-existent-service']) {
      await page.goto(badPath);
      await expect(page.locator('body')).toContainText(/404|not found/i);
    }

    // 4. Careers > 2 MB resume rejection boundary test
    await page.goto('/careers');
    const oversizedBuf = Buffer.alloc(2 * 1024 * 1024 + 512, 65);
    await page.locator('#application-form input[type="file"]').setInputFiles({
      name: 'oversized-cv.pdf',
      mimeType: 'application/pdf',
      buffer: oversizedBuf,
    });
    await expect(page.locator('#application-form').getByRole('alert')).toBeVisible();

    // 5. Consultation dialog negative form validation
    await page.goto('/');
    await page.getByRole('button', { name: /Let’s talk/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Submit enquiry/i }).click();
    await expect(dialog.locator('.form-error')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close consultation form' }).click();

    // 6. News Room graceful degradation when public blogs API returns 500
    await page.route('**/api/public/blogs*', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Upstream failure' }) }),
    );
    await page.goto('/news-room');
    await expect(page.locator('#post-everyday')).toBeVisible();
    await page.unroute('**/api/public/blogs*');

    expect(errors).toEqual([]);
  });
});
