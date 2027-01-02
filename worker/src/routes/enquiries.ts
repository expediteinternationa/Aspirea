import { parseAndValidateMobile } from '../../../src/lib/phone';
import {
  decryptEmailSecrets,
  dispatchEnquiryEmails,
  encryptEmailSecrets,
  getOrCreateEmailSettings,
  parseEmailList,
  runSmtpConnectionTest,
  sanitizeEmailSettingForClient,
  sendAdminTestEmail,
  sendVisitorOtpEmail,
  stripHeaderControls,
  type EmailAuthMode,
  type EmailEncryption,
  type EnquiryRecordForEmail,
} from '../email';
import { canAccessEmailSettings, getEnquiryAccess } from '../permissions';
import {
  audit,
  checkRateLimit,
  clientIp,
  error,
  isLoopbackHost,
  isValidEmail,
  json,
  notify,
  notifyMainAdmins,
  randomToken,
  readJson,
  sha256Hex,
  timingSafeEqual,
} from '../security';
import type { Env, SessionUser } from '../types';

const ENQUIRY_SOURCES = ['CONTACT_US', 'CONSULTATION_MODAL', 'COST_CALCULATOR', 'CAREERS', 'GENERAL'] as const;
const ENQUIRY_STATUSES = ['NEW', 'IN_PROGRESS', 'CONTACTED', 'RESOLVED', 'CLOSED'] as const;

type EnquiryRow = EnquiryRecordForEmail & {
  pageUrl: string | null;
  mobile_number?: string;
  country_code?: string;
  email_verified?: number;
  created_at?: number | null;
  updated_at?: number | null;
  status: string;
  notificationStatus: string;
  customerAutoReplyStatus: string;
  lastDeliveryError: string | null;
  assignedToId: string | null;
  assignedById: string | null;
  assignedAt: string | null;
  notes: string | null;
  ipAddress: string | null;
  updatedAt: string;
  assignedToName?: string | null;
  assignedToEmail?: string | null;
  assignedByName?: string | null;
};

function mapEnquiryForClient(r: EnquiryRow, assignedOnly: boolean) {
  const { mobile_number, country_code, email_verified, created_at, updated_at, ...rest } = r;
  return {
    ...rest,
    mobileNumber: mobile_number || r.phone,
    countryCode: country_code || '+91',
    emailVerified: Boolean(email_verified),
    createdAtEpoch: created_at ?? null,
    updatedAtEpoch: updated_at ?? null,
    lastDeliveryError: assignedOnly ? null : r.lastDeliveryError,
  };
}

function generateReferenceCode(): string {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const hex = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `ENQ-${ymd}-${hex}`;
}

const MAX_RESUME_BYTES = 2 * 1024 * 1024;

function sanitizeResumeFilename(name: string): string {
  const cleaned = stripHeaderControls(name)
    .replace(/[/\\]+/g, '_')
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .trim();
  return (cleaned || 'resume.pdf').slice(0, 120);
}

function detectResumeFile(filename: string, bytes: Uint8Array): { ext: 'pdf' | 'doc' | 'docx'; mime: string } | null {
  const lower = filename.toLowerCase();
  const ext = lower.endsWith('.pdf') ? 'pdf' : lower.endsWith('.docx') ? 'docx' : lower.endsWith('.doc') ? 'doc' : null;
  if (!ext || bytes.byteLength < 8) return null;

  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  const isDoc = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

  if (ext === 'pdf' && isPdf) return { ext: 'pdf', mime: 'application/pdf' };
  if (ext === 'doc' && isDoc) return { ext: 'doc', mime: 'application/msword' };
  if (ext === 'docx' && isZip) {
    return { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
  return null;
}

const EMAIL_OTP_TTL_MS = 10 * 60 * 1000;

function generateSixDigitOtp(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

// ---------- Public Enquiry Email OTP Verification ----------

export async function handleSendEnquiryEmailOtp(request: Request, env: Env): Promise<Response> {
  const ip = clientIp(request);
  const ipRate = await checkRateLimit(env, `enquiry-otp-ip:${ip}`, 20, 900);
  if (!ipRate.allowed) {
    return error(429, `Too many OTP requests. Try again in ${ipRate.retryAfter}s.`);
  }

  const body = await readJson<{ email?: string }>(request);
  const normalizedEmail = stripHeaderControls(String(body?.email ?? '')).toLowerCase().slice(0, 180);
  if (!isValidEmail(normalizedEmail)) {
    return error(400, 'Please enter a valid email address first.');
  }

  const emailRate = await checkRateLimit(env, `enquiry-otp-email:${normalizedEmail}`, 8, 900);
  if (!emailRate.allowed) {
    return error(429, `Too many OTP requests for this email. Try again in ${emailRate.retryAfter}s.`);
  }

  const { setting } = await getOrCreateEmailSettings(env);
  if (!setting.emailOtpEnabled) {
    return json({
      ok: true,
      otpRequired: false,
      message: 'Email OTP verification is currently disabled by administrator.',
    });
  }

  const otp = generateSixDigitOtp();
  const salt = randomToken(16);
  const otpHash = await sha256Hex(`${salt}:${normalizedEmail}:${otp}`);
  const challengeId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + EMAIL_OTP_TTL_MS).toISOString();

  await env.DB.prepare(
    `INSERT INTO EnquiryEmailOtp (id, email, otpHash, salt, attempts, expiresAt, ipAddress, createdAt)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
  )
    .bind(challengeId, normalizedEmail, otpHash, salt, expiresAt, ip, now.toISOString())
    .run();

  const mailRes = await sendVisitorOtpEmail(env, normalizedEmail, otp);
  if (mailRes.configured) {
    if (!mailRes.sent) {
      return error(502, 'Unable to send the verification OTP email right now. Please try again shortly.');
    }
    return json({
      ok: true,
      otpRequired: true,
      challengeId,
      email: normalizedEmail,
      delivery: 'EMAIL',
      message: `A 6-digit verification OTP has been sent to ${normalizedEmail}.`,
    });
  }

  // Only allow local preview OTP display on loopback when Gmail SMTP is not yet configured
  if (isLoopbackHost(new URL(request.url).hostname)) {
    return json({
      ok: true,
      otpRequired: true,
      challengeId,
      email: normalizedEmail,
      delivery: 'LOCAL_DEMO',
      demoOtp: otp,
      message: `Local preview mode (Gmail SMTP not configured): Email OTP generated for ${normalizedEmail}.`,
    });
  }

  return error(503, 'Email OTP delivery is not configured yet. Please configure Gmail SMTP in Admin Dashboard.');
}

export async function handleVerifyEnquiryEmailOtp(request: Request, env: Env): Promise<Response> {
  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `enquiry-otp-verify:${ip}`, 30, 900);
  if (!rate.allowed) {
    return error(429, `Too many verification attempts. Try again in ${rate.retryAfter}s.`);
  }

  const body = await readJson<{ challengeId?: string; email?: string; otp?: string }>(request);
  const challengeId = stripHeaderControls(String(body?.challengeId ?? '')).trim();
  const normalizedEmail = stripHeaderControls(String(body?.email ?? '')).toLowerCase().slice(0, 180);
  const otp = stripHeaderControls(String(body?.otp ?? '')).replace(/\D/g, '').slice(0, 6);

  if (!challengeId || !isValidEmail(normalizedEmail) || otp.length !== 6) {
    return error(400, 'Enter the 6-digit verification OTP sent to your email address.');
  }

  const row = await env.DB.prepare(
    `SELECT id, email, otpHash, salt, attempts, expiresAt, consumedAt
     FROM EnquiryEmailOtp WHERE id = ?`,
  )
    .bind(challengeId)
    .first<{
      id: string;
      email: string;
      otpHash: string;
      salt: string;
      attempts: number;
      expiresAt: string;
      consumedAt: string | null;
    }>();

  const now = new Date().toISOString();
  if (!row || row.email.toLowerCase() !== normalizedEmail || row.consumedAt || row.expiresAt <= now) {
    return error(400, 'Your Email OTP has expired or is invalid. Please request a new OTP.');
  }
  if (row.attempts >= 5) {
    return error(429, 'Too many incorrect OTP attempts. Please request a new Email OTP.');
  }

  const candidateHash = await sha256Hex(`${row.salt}:${normalizedEmail}:${otp}`);
  if (!timingSafeEqual(candidateHash, row.otpHash)) {
    await env.DB.prepare(`UPDATE EnquiryEmailOtp SET attempts = attempts + 1 WHERE id = ?`).bind(row.id).run();
    return error(400, 'The Email OTP entered does not match. Please try again.');
  }

  const verificationToken = randomToken(24);
  const verificationTokenHash = await sha256Hex(verificationToken);
  await env.DB.prepare(
    `UPDATE EnquiryEmailOtp SET verifiedAt = ?, verificationTokenHash = ? WHERE id = ?`,
  )
    .bind(now, verificationTokenHash, row.id)
    .run();

  return json({
    ok: true,
    email: normalizedEmail,
    verificationToken,
    message: 'Email address verified cleanly.',
  });
}

// ---------- Public Enquiry Submission ----------

export async function handleSubmitPublicEnquiry(request: Request, env: Env): Promise<Response> {
  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `enquiry:${ip}`, 25, 900);
  if (!rate.allowed) {
    return error(429, `Too many enquiries submitted recently. Try again in ${rate.retryAfter}s.`);
  }

  type PublicEnquiryPayload = {
    fullName?: string;
    email?: string;
    phone?: string;
    mobileNumber?: string;
    countryCode?: string;
    company?: string;
    service?: string;
    message?: string;
    source?: string;
    pageUrl?: string;
    consent?: boolean;
    emailVerificationToken?: string;
    metadata?: Record<string, unknown>;
  };

  let body: PublicEnquiryPayload | null = null;
  let uploadedFile: File | null = null;
  const contentType = (request.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    try {
      const form = await request.formData();
      const rawPayload = form.get('payload');
      if (typeof rawPayload === 'string' && rawPayload.trim()) {
        body = JSON.parse(rawPayload) as PublicEnquiryPayload;
      } else {
        body = {
          fullName: String(form.get('fullName') ?? ''),
          email: String(form.get('email') ?? ''),
          phone: String(form.get('phone') ?? ''),
          mobileNumber: String(form.get('mobileNumber') ?? ''),
          countryCode: String(form.get('countryCode') ?? '+91'),
          company: String(form.get('company') ?? ''),
          service: String(form.get('service') ?? ''),
          message: String(form.get('message') ?? ''),
          source: String(form.get('source') ?? ''),
          pageUrl: String(form.get('pageUrl') ?? ''),
          consent: form.get('consent') === 'true',
          emailVerificationToken: String(form.get('emailVerificationToken') ?? ''),
        };
      }
      const att = form.get('attachment');
      if (att instanceof File && att.size > 0) {
        uploadedFile = att;
      }
    } catch {
      return error(400, 'Invalid multipart enquiry payload.');
    }
  } else {
    body = await readJson<PublicEnquiryPayload>(request);
  }

  if (!body) return error(400, 'Invalid enquiry payload.');

  const source = ENQUIRY_SOURCES.includes((body.source ?? 'CONTACT_US') as (typeof ENQUIRY_SOURCES)[number])
    ? (body.source as (typeof ENQUIRY_SOURCES)[number])
    : 'CONTACT_US';
  const fullName = stripHeaderControls(String(body.fullName ?? '')).slice(0, 140);
  const email = stripHeaderControls(String(body.email ?? '')).toLowerCase().slice(0, 180);
  const rawCountryCode = stripHeaderControls(String(body.countryCode ?? '+91')).slice(0, 12);
  const rawMobileInput = stripHeaderControls(String(body.mobileNumber ?? body.phone ?? '')).slice(0, 32);
  const company = stripHeaderControls(String(body.company ?? '')).slice(0, 140) || null;
  const service = stripHeaderControls(String(body.service ?? 'General Enquiry')).slice(0, 160) || 'General Enquiry';
  const message = String(body.message ?? '').replace(/\0/g, '').trim().slice(0, 6000);
  const pageUrl = stripHeaderControls(String(body.pageUrl ?? '')).slice(0, 300) || null;
  const emailVerificationToken = stripHeaderControls(String(body.emailVerificationToken ?? '')).trim();

  if (fullName.length < 2) return error(400, 'Please enter your full name.');
  if (!isValidEmail(email)) {
    return error(400, 'Please enter a valid email address.');
  }
  const phoneCheck = parseAndValidateMobile(rawCountryCode, rawMobileInput);
  if (!phoneCheck.ok) {
    return error(400, phoneCheck.error);
  }
  const { countryCode, mobileNumber, formattedPhone: phone } = phoneCheck;

  if ((source === 'CONTACT_US' || source === 'CONSULTATION_MODAL' || source === 'CAREERS') && body.consent !== true) {
    return error(400, 'Consent is required before submitting an enquiry.');
  }
  if ((source === 'CONTACT_US' || source === 'CONSULTATION_MODAL') && message.length < 10) {
    return error(400, 'Please describe your project (at least 10 characters).');
  }
  if (!message) {
    return error(400, 'Enquiry message details are required.');
  }

  const { setting } = await getOrCreateEmailSettings(env);
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const nowEpochMs = nowDate.getTime();
  let emailVerifiedInt = 0;

  if (setting.emailOtpEnabled) {
    if (!emailVerificationToken) {
      return error(400, 'Please verify your email address with the Email OTP before submitting.');
    }
    const tokenHash = await sha256Hex(emailVerificationToken);
    const otpRow = await env.DB.prepare(
      `SELECT id FROM EnquiryEmailOtp
       WHERE verificationTokenHash = ? AND lower(email) = ? AND verifiedAt IS NOT NULL AND consumedAt IS NULL AND expiresAt > ?
       LIMIT 1`,
    )
      .bind(tokenHash, email, now)
      .first<{ id: string }>();

    if (!otpRow) {
      return error(400, 'Email OTP verification is invalid or expired. Please verify your email again.');
    }
    const consumeRes = await env.DB.prepare(
      `UPDATE EnquiryEmailOtp SET consumedAt = ? WHERE id = ? AND consumedAt IS NULL`,
    )
      .bind(now, otpRow.id)
      .run();
    if (!consumeRes.meta?.changes) {
      return error(400, 'This Email OTP verification has already been used. Please request a new OTP.');
    }
    emailVerifiedInt = 1;
  } else if (emailVerificationToken) {
    const tokenHash = await sha256Hex(emailVerificationToken);
    const otpRow = await env.DB.prepare(
      `SELECT id FROM EnquiryEmailOtp
       WHERE verificationTokenHash = ? AND lower(email) = ? AND verifiedAt IS NOT NULL AND consumedAt IS NULL AND expiresAt > ?
       LIMIT 1`,
    )
      .bind(tokenHash, email, now)
      .first<{ id: string }>();
    if (otpRow) {
      await env.DB.prepare(`UPDATE EnquiryEmailOtp SET consumedAt = ? WHERE id = ? AND consumedAt IS NULL`)
        .bind(now, otpRow.id)
        .run();
      emailVerifiedInt = 1;
    }
  }

  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'Website not seeded.');

  const id = crypto.randomUUID();
  const referenceCode = generateReferenceCode();

  let attachmentMeta: Record<string, unknown> = {};
  if (uploadedFile) {
    if (uploadedFile.size > MAX_RESUME_BYTES) {
      return error(400, 'Résumé exceeds the 2 MB maximum size limit.');
    }
    const bytes = new Uint8Array(await uploadedFile.arrayBuffer());
    const safeName = sanitizeResumeFilename(uploadedFile.name);
    const detected = detectResumeFile(safeName, bytes);
    if (!detected) {
      return error(400, 'Résumé must be a valid PDF, DOC, or DOCX file (max 2 MB).');
    }
    const storageKey = `enquiries/resumes/${id}/${safeName}`;
    await env.MEDIA_BUCKET.put(storageKey, bytes, {
      httpMetadata: { contentType: detected.mime },
    });
    attachmentMeta = {
      resumeStorageKey: storageKey,
      resumeFilename: safeName,
      resumeMimeType: detected.mime,
      resumeSizeBytes: bytes.byteLength,
    };
  }

  const safeMeta = JSON.stringify({
    ...(body.metadata && typeof body.metadata === 'object' ? body.metadata : {}),
    ...attachmentMeta,
    emailVerified: Boolean(emailVerifiedInt),
    countryCode,
  });

  // Step 2: Persist enquiry in Cloudflare D1 first (mobile_number stored strictly as TEXT preserving leading zeros).
  try {
    await env.DB.prepare(
      `INSERT INTO Enquiry (
         id, referenceCode, websiteId, source, pageUrl, fullName, email, phone,
         mobile_number, country_code, email_verified, company,
         service, message, metadataJson, status, notificationStatus, customerAutoReplyStatus,
         ipAddress, createdAt, updatedAt, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', 'PENDING', 'SKIPPED', ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        referenceCode,
        website.id,
        source,
        pageUrl,
        fullName,
        email,
        phone,
        mobileNumber,
        countryCode,
        emailVerifiedInt,
        company,
        service,
        message,
        safeMeta,
        ip,
        now,
        now,
        nowEpochMs,
        nowEpochMs,
      )
      .run();
  } catch (err) {
    if (typeof attachmentMeta.resumeStorageKey === 'string') {
      await env.MEDIA_BUCKET.delete(attachmentMeta.resumeStorageKey).catch(() => undefined);
    }
    throw err;
  }

  const enquiryRecord: EnquiryRecordForEmail = {
    id,
    referenceCode,
    websiteId: website.id,
    source,
    fullName,
    email,
    phone,
    company,
    service,
    message,
    metadataJson: safeMeta,
    createdAt: now,
  };

  // Steps 3-8: Load active config, notify configured receivers with Reply-To: visitor email, optionally auto-reply, log delivery status.
  const dispatch = await dispatchEnquiryEmails(env, enquiryRecord, { sendAdmin: true, sendCustomer: true });

  const doneDate = new Date();
  const doneAt = doneDate.toISOString();
  await env.DB.prepare(
    `UPDATE Enquiry
     SET notificationStatus = ?, customerAutoReplyStatus = ?, lastDeliveryError = ?, updatedAt = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(dispatch.notificationStatus, dispatch.customerAutoReplyStatus, dispatch.errorMessage, doneAt, doneDate.getTime(), id)
    .run();

  await notifyMainAdmins(
    env,
    'ENQUIRY_RECEIVED',
    `New enquiry ${referenceCode} from ${fullName}`,
    `${fullName} submitted an enquiry for "${service}" via ${source}. Email status: ${dispatch.notificationStatus}.`,
    id,
    'Enquiry',
  );

  await audit(
    env,
    null,
    'enquiry.submit',
    'Enquiry',
    id,
    {
      referenceCode,
      source,
      service,
      notificationStatus: dispatch.notificationStatus,
      customerAutoReplyStatus: dispatch.customerAutoReplyStatus,
    },
    { eventType: 'System Events', newValue: { referenceCode, status: 'NEW', notificationStatus: dispatch.notificationStatus } },
  );

  // Step 9: Return clean, honest status message without ever exposing SMTP secrets.
  let userMessage = `Enquiry saved (Ref: ${referenceCode}). Our team has been notified by email.`;
  if (dispatch.notificationStatus === 'FAILED') {
    userMessage = `Enquiry saved (Ref: ${referenceCode}). Your enquiry is recorded safely, though automated email delivery could not be completed right now.`;
  } else if (dispatch.notificationStatus === 'SKIPPED') {
    userMessage = `Enquiry saved (Ref: ${referenceCode}). Your enquiry has been recorded and queued for our team.`;
  }

  return json(
    {
      ok: true,
      id,
      referenceCode,
      notificationStatus: dispatch.notificationStatus,
      customerAutoReplyStatus: dispatch.customerAutoReplyStatus,
      message: userMessage,
    },
    { status: 201 },
  );
}

// ---------- Admin Email Settings & Templates ----------

export async function handleGetEmailSettings(env: Env, user: SessionUser): Promise<Response> {
  if (!(await canAccessEmailSettings(env, user))) {
    return error(403, 'Email Configuration is restricted to authorized administrators.');
  }
  const { setting, templates } = await getOrCreateEmailSettings(env);
  return json({
    settings: sanitizeEmailSettingForClient(setting, env),
    templates: templates.map((t) => ({ ...t, enabled: Boolean(t.enabled) })),
  });
}

export async function handleUpdateEmailSettings(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!(await canAccessEmailSettings(env, user))) {
    return error(403, 'Only authorized administrators can modify Email Configuration.');
  }

  const body = await readJson<{
    provider?: string;
    smtpHost?: string;
    smtpPort?: number;
    encryption?: string;
    authMode?: string;
    senderEmail?: string;
    senderDisplayName?: string;
    receiverEmail?: string;
    additionalReceiverEmails?: string[] | string;
    ccEmail?: string;
    bccEmail?: string;
    replyToEmail?: string;
    subjectTemplate?: string;
    notificationsEnabled?: boolean;
    customerAutoReplyEnabled?: boolean;
    emailOtpEnabled?: boolean;
    oauthClientId?: string;
    oauthClientSecret?: string;
    oauthRefreshToken?: string;
    appPassword?: string;
    clearAppPassword?: boolean;
    clearOAuthCredentials?: boolean;
  }>(request);

  if (!body) return error(400, 'Invalid email configuration payload.');

  const { setting } = await getOrCreateEmailSettings(env);
  const existingSecrets = await decryptEmailSecrets(env, setting.websiteId, setting.encryptedSecrets);

  const smtpHost = stripHeaderControls(body.smtpHost ?? setting.smtpHost ?? 'smtp.gmail.com');
  if (!smtpHost || /[\s/\\]/.test(smtpHost) || smtpHost.length > 200) {
    return error(400, 'Enter a valid SMTP Host (for Gmail use smtp.gmail.com).');
  }
  const smtpPort = Number(body.smtpPort ?? setting.smtpPort ?? 587);
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    return error(400, 'SMTP Port must be between 1 and 65535 (587 for STARTTLS).');
  }
  const encryption: EmailEncryption = body.encryption === 'TLS' ? 'TLS' : 'STARTTLS';
  const authMode: EmailAuthMode = body.authMode === 'APP_PASSWORD' ? 'APP_PASSWORD' : 'OAUTH2';

  const senderEmail = stripHeaderControls(body.senderEmail ?? setting.senderEmail).toLowerCase();
  if (senderEmail && !isValidEmail(senderEmail)) {
    return error(400, 'Sender Email must be a valid email address.');
  }
  const senderDisplayName = stripHeaderControls(body.senderDisplayName ?? setting.senderDisplayName ?? 'ASPIREA Enquiries').slice(0, 120);

  const receiverEmail = stripHeaderControls(body.receiverEmail ?? setting.receiverEmail).toLowerCase();
  if (receiverEmail && !isValidEmail(receiverEmail)) {
    return error(400, 'Primary Receiver Email must be a valid email address.');
  }

  const parsedAdditional = parseEmailList(
    body.additionalReceiverEmails !== undefined ? body.additionalReceiverEmails : setting.additionalReceiverEmails,
  );
  if (parsedAdditional.invalid.length > 0) {
    return error(400, `Invalid additional receiver email(s): ${parsedAdditional.invalid.join(', ')}`);
  }

  const parsedCc = parseEmailList(body.ccEmail !== undefined ? body.ccEmail : setting.ccEmail);
  if (parsedCc.invalid.length > 0) {
    return error(400, `Invalid CC email(s): ${parsedCc.invalid.join(', ')}`);
  }

  const parsedBcc = parseEmailList(body.bccEmail !== undefined ? body.bccEmail : setting.bccEmail);
  if (parsedBcc.invalid.length > 0) {
    return error(400, `Invalid BCC email(s): ${parsedBcc.invalid.join(', ')}`);
  }

  const replyToEmail = stripHeaderControls(body.replyToEmail !== undefined ? body.replyToEmail : setting.replyToEmail).toLowerCase();
  if (replyToEmail && !isValidEmail(replyToEmail)) {
    return error(400, 'Reply-To Email must be a valid email address.');
  }

  const subjectTemplate = stripHeaderControls(body.subjectTemplate ?? setting.subjectTemplate ?? 'New Enquiry [{{reference}}] from {{name}}').slice(0, 240);
  const notificationsEnabled =
    typeof body.notificationsEnabled === 'boolean' ? (body.notificationsEnabled ? 1 : 0) : setting.notificationsEnabled;
  const customerAutoReplyEnabled =
    typeof body.customerAutoReplyEnabled === 'boolean'
      ? body.customerAutoReplyEnabled
        ? 1
        : 0
      : setting.customerAutoReplyEnabled;
  const emailOtpEnabled =
    typeof body.emailOtpEnabled === 'boolean'
      ? body.emailOtpEnabled
        ? 1
        : 0
      : (setting.emailOtpEnabled ?? 1);
  const oauthClientId = stripHeaderControls(body.oauthClientId !== undefined ? body.oauthClientId : setting.oauthClientId).slice(0, 250);

  const nextSecrets = { ...existingSecrets };
  let credentialsChanged = false;
  if (body.clearAppPassword) {
    delete nextSecrets.appPassword;
    credentialsChanged = true;
  } else if (body.appPassword && body.appPassword.trim()) {
    nextSecrets.appPassword = body.appPassword.replace(/\s+/g, '');
    credentialsChanged = true;
  }

  if (body.clearOAuthCredentials) {
    delete nextSecrets.oauthClientSecret;
    delete nextSecrets.oauthRefreshToken;
    credentialsChanged = true;
  } else {
    if (body.oauthClientSecret && body.oauthClientSecret.trim()) {
      nextSecrets.oauthClientSecret = body.oauthClientSecret.trim();
      credentialsChanged = true;
    }
    if (body.oauthRefreshToken && body.oauthRefreshToken.trim()) {
      nextSecrets.oauthRefreshToken = body.oauthRefreshToken.trim();
      credentialsChanged = true;
    }
  }

  const encryptedSecrets = await encryptEmailSecrets(env, setting.websiteId, nextSecrets);
  const hasAppPassword = nextSecrets.appPassword ? 1 : 0;
  const hasOAuthCredentials = oauthClientId && nextSecrets.oauthClientSecret && nextSecrets.oauthRefreshToken ? 1 : 0;
  const now = new Date().toISOString();

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE EmailSetting
       SET provider = 'GMAIL',
           smtpHost = ?,
           smtpPort = ?,
           encryption = ?,
           authMode = ?,
           senderEmail = ?,
           senderDisplayName = ?,
           receiverEmail = ?,
           additionalReceiverEmails = ?,
           ccEmail = ?,
           bccEmail = ?,
           replyToEmail = ?,
           subjectTemplate = ?,
           notificationsEnabled = ?,
           customerAutoReplyEnabled = ?,
           emailOtpEnabled = ?,
           oauthClientId = ?,
           encryptedSecrets = ?,
           hasAppPassword = ?,
           hasOAuthCredentials = ?,
           credentialsUpdatedAt = CASE WHEN ? = 1 THEN ? ELSE credentialsUpdatedAt END,
           updatedById = ?,
           updatedAt = ?
       WHERE id = ?`,
    ).bind(
      smtpHost,
      smtpPort,
      encryption,
      authMode,
      senderEmail,
      senderDisplayName,
      receiverEmail,
      JSON.stringify(parsedAdditional.valid),
      parsedCc.valid.join(', '),
      parsedBcc.valid.join(', '),
      replyToEmail,
      subjectTemplate,
      notificationsEnabled,
      customerAutoReplyEnabled,
      emailOtpEnabled,
      oauthClientId,
      encryptedSecrets,
      hasAppPassword,
      hasOAuthCredentials,
      credentialsChanged ? 1 : 0,
      now,
      user.id,
      now,
      setting.id,
    ),
    env.DB.prepare(
      `UPDATE EmailTemplate
       SET subjectTemplate = ?, updatedById = ?, updatedAt = ?
       WHERE websiteId = ? AND templateKey = 'ADMIN_ENQUIRY_NOTIFICATION'`,
    ).bind(subjectTemplate, user.id, now, setting.websiteId),
  ]);

  // Never log secrets or credentials in audit records!
  await audit(
    env,
    user.id,
    'email.settings.update',
    'EmailSetting',
    setting.id,
    {
      smtpHost,
      smtpPort,
      encryption,
      authMode,
      senderEmail,
      receiverEmail,
      additionalCount: parsedAdditional.valid.length,
      ccCount: parsedCc.valid.length,
      bccCount: parsedBcc.valid.length,
      notificationsEnabled: Boolean(notificationsEnabled),
      customerAutoReplyEnabled: Boolean(customerAutoReplyEnabled),
      credentialsUpdated: credentialsChanged,
    },
    { eventType: 'System Settings', newValue: { senderEmail, receiverEmail, authMode, notificationsEnabled: Boolean(notificationsEnabled) } },
  );

  const { setting: refreshed, templates } = await getOrCreateEmailSettings(env);
  return json({
    ok: true,
    settings: sanitizeEmailSettingForClient(refreshed, env),
    templates: templates.map((t) => ({ ...t, enabled: Boolean(t.enabled) })),
  });
}

export async function handleUpdateEmailTemplate(
  request: Request,
  env: Env,
  user: SessionUser,
  templateKey: string,
): Promise<Response> {
  if (!(await canAccessEmailSettings(env, user))) {
    return error(403, 'Only authorized administrators can update email templates.');
  }
  if (templateKey !== 'ADMIN_ENQUIRY_NOTIFICATION' && templateKey !== 'CUSTOMER_AUTO_REPLY') {
    return error(404, 'Unknown email template.');
  }
  const body = await readJson<{
    subjectTemplate?: string;
    bodyTextTemplate?: string;
    bodyHtmlTemplate?: string;
    enabled?: boolean;
  }>(request);
  if (!body) return error(400, 'Invalid template payload.');

  const { setting } = await getOrCreateEmailSettings(env);
  const subjectTemplate = stripHeaderControls(String(body.subjectTemplate ?? '')).slice(0, 240);
  const bodyTextTemplate = String(body.bodyTextTemplate ?? '').trim().slice(0, 12_000);
  const bodyHtmlTemplate = String(body.bodyHtmlTemplate ?? '').trim().slice(0, 24_000);
  if (!subjectTemplate || !bodyTextTemplate) {
    return error(400, 'Subject template and plain text body template are required.');
  }
  const enabled = typeof body.enabled === 'boolean' ? (body.enabled ? 1 : 0) : 1;
  const now = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE EmailTemplate
       SET subjectTemplate = ?, bodyTextTemplate = ?, bodyHtmlTemplate = ?, enabled = ?, updatedById = ?, updatedAt = ?
       WHERE websiteId = ? AND templateKey = ?`,
    ).bind(subjectTemplate, bodyTextTemplate, bodyHtmlTemplate || bodyTextTemplate, enabled, user.id, now, setting.websiteId, templateKey),
  ];

  if (templateKey === 'ADMIN_ENQUIRY_NOTIFICATION') {
    stmts.push(
      env.DB.prepare(`UPDATE EmailSetting SET subjectTemplate = ?, updatedAt = ? WHERE id = ?`).bind(subjectTemplate, now, setting.id),
    );
  }
  await env.DB.batch(stmts);
  await audit(env, user.id, 'email.template.update', 'EmailTemplate', templateKey, { enabled: Boolean(enabled) });
  return json({ ok: true });
}

export async function handleTestSmtpConnection(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!(await canAccessEmailSettings(env, user))) {
    return error(403, 'Only authorized administrators can test SMTP connections.');
  }
  const body = await readJson<{
    smtpHost?: string;
    smtpPort?: number;
    encryption?: EmailEncryption;
    authMode?: EmailAuthMode;
    senderEmail?: string;
    oauthClientId?: string;
    oauthClientSecret?: string;
    oauthRefreshToken?: string;
    appPassword?: string;
  }>(request);

  const result = await runSmtpConnectionTest(env, user.id, body ?? undefined);
  await audit(env, user.id, 'email.smtp.test_connection', 'EmailSetting', 'smtp-check', {
    ok: result.ok,
    status: result.ok ? 'SUCCESS' : 'FAILED',
  });
  return json({
    ok: result.ok,
    message: result.ok ? result.smtpResponse ?? 'SMTP connection succeeded.' : result.errorMessage ?? 'SMTP connection failed.',
  });
}

export async function handleSendTestEmail(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!(await canAccessEmailSettings(env, user))) {
    return error(403, 'Only authorized administrators can send test emails.');
  }
  const body = await readJson<{
    recipientEmail?: string;
    smtpHost?: string;
    smtpPort?: number;
    encryption?: EmailEncryption;
    authMode?: EmailAuthMode;
    senderEmail?: string;
    senderDisplayName?: string;
    replyToEmail?: string;
    oauthClientId?: string;
    oauthClientSecret?: string;
    oauthRefreshToken?: string;
    appPassword?: string;
  }>(request);

  const result = await sendAdminTestEmail(env, user.id, body?.recipientEmail, body ?? undefined);
  await audit(env, user.id, 'email.smtp.send_test', 'EmailSetting', 'test-email', {
    ok: result.ok,
    recipient: result.recipient ?? body?.recipientEmail ?? null,
  });
  return json({
    ok: result.ok,
    recipient: result.recipient,
    message: result.ok
      ? `Test email sent cleanly to ${result.recipient}.`
      : result.errorMessage ?? 'Test email failed.',
  });
}

export async function handleListEmailDeliveryLogs(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!(await canAccessEmailSettings(env, user))) {
    return error(403, 'Email delivery logs are restricted to authorized administrators.');
  }
  const url = new URL(request.url);
  const status = url.searchParams.get('status')?.trim().toUpperCase() || '';
  const kind = url.searchParams.get('kind')?.trim().toUpperCase() || '';
  const q = url.searchParams.get('q')?.trim().toLowerCase() || '';
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const rawSize = Number.parseInt(url.searchParams.get('pageSize') ?? '10', 10) || 10;
  const pageSize = [10, 25, 50, 100].includes(rawSize) ? rawSize : 10;
  const offset = (page - 1) * pageSize;

  const conds: string[] = ['1 = 1'];
  const binds: unknown[] = [];
  if (status && status !== 'ALL') {
    conds.push('l.status = ?');
    binds.push(status);
  }
  if (kind && kind !== 'ALL') {
    conds.push('l.kind = ?');
    binds.push(kind);
  }
  if (q) {
    conds.push('(lower(l.recipientEmails) LIKE ? OR lower(l.subject) LIKE ? OR lower(COALESCE(l.errorMessage, \'\')) LIKE ? OR lower(l.senderEmail) LIKE ?)');
    const pat = `%${q}%`;
    binds.push(pat, pat, pat, pat);
  }
  const where = conds.join(' AND ');

  const [countRow, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM EmailDeliveryLog l WHERE ${where}`).bind(...binds).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT l.id, l.enquiryId, l.kind, l.provider, l.authMode, l.senderEmail,
              l.recipientEmails, l.ccEmails, l.bccEmails, l.replyToEmail, l.subject,
              l.status, l.smtpResponse, l.errorMessage, l.triggeredById, l.createdAt,
              e.referenceCode AS enquiryRef, u.name AS triggeredByName
       FROM EmailDeliveryLog l
       LEFT JOIN Enquiry e ON e.id = l.enquiryId
       LEFT JOIN User u ON u.id = l.triggeredById
       WHERE ${where}
       ORDER BY l.createdAt DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(...binds, pageSize, offset)
      .all(),
  ]);

  const total = countRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return json({
    logs: rows.results ?? [],
    total,
    page: Math.min(page, totalPages),
    pageSize,
    totalPages,
  });
}

// ---------- Enquiries Dashboard APIs ----------

function buildEnquiryQueryFilter(
  url: URL,
  user: SessionUser,
  access: Awaited<ReturnType<typeof getEnquiryAccess>>,
) {
  const status = url.searchParams.get('status')?.trim().toUpperCase() || '';
  const notificationStatus = url.searchParams.get('notificationStatus')?.trim().toUpperCase() || '';
  const source = url.searchParams.get('source')?.trim().toUpperCase() || '';
  const assignedToId = url.searchParams.get('assignedToId')?.trim() || '';
  const dateFrom = url.searchParams.get('dateFrom')?.trim().slice(0, 10) || '';
  const dateTo = url.searchParams.get('dateTo')?.trim().slice(0, 10) || '';
  const q = url.searchParams.get('q')?.trim().toLowerCase() || '';

  const conds: string[] = ['1 = 1'];
  const binds: unknown[] = [];

  if (access.assignedOnly) {
    conds.push('e.assignedToId = ?');
    binds.push(user.id);
  } else if (assignedToId === 'UNASSIGNED') {
    conds.push('e.assignedToId IS NULL');
  } else if (assignedToId && assignedToId !== 'ALL') {
    conds.push('e.assignedToId = ?');
    binds.push(assignedToId);
  }

  if (status && status !== 'ALL') {
    conds.push('e.status = ?');
    binds.push(status);
  }
  if (notificationStatus && notificationStatus !== 'ALL') {
    conds.push('e.notificationStatus = ?');
    binds.push(notificationStatus);
  }
  if (source && source !== 'ALL') {
    conds.push('e.source = ?');
    binds.push(source);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    conds.push('substr(e.createdAt, 1, 10) >= ?');
    binds.push(dateFrom);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    conds.push('substr(e.createdAt, 1, 10) <= ?');
    binds.push(dateTo);
  }
  if (q) {
    const pat = `%${q}%`;
    const digitsOnly = q.replace(/[\s\-()]+/g, '');
    const digitPat = `%${digitsOnly || q}%`;
    conds.push(
      `(lower(e.id) LIKE ? OR lower(e.referenceCode) LIKE ? OR lower(e.fullName) LIKE ? OR lower(e.email) LIKE ? OR lower(e.phone) LIKE ? OR lower(e.mobile_number) LIKE ? OR lower(e.country_code) LIKE ? OR REPLACE(REPLACE(e.mobile_number, ' ', ''), '-', '') LIKE ? OR lower(COALESCE(e.company,'')) LIKE ? OR lower(e.service) LIKE ? OR lower(e.message) LIKE ?)`,
    );
    binds.push(pat, pat, pat, pat, pat, pat, pat, digitPat, pat, pat, pat);
  }
  return { where: conds.join(' AND '), binds };
}

export async function handleListEnquiries(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const access = await getEnquiryAccess(env, user);
  if (!access.canView) {
    return error(403, 'You do not have permission to view enquiries.');
  }

  const url = new URL(request.url);
  const { where, binds } = buildEnquiryQueryFilter(url, user, access);
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const rawSize = Number.parseInt(url.searchParams.get('pageSize') ?? '10', 10) || 10;
  const pageSize = [10, 25, 50, 100].includes(rawSize) ? rawSize : 10;
  const offset = (page - 1) * pageSize;

  const summaryScope = access.assignedOnly ? 'e.assignedToId = ?' : '1 = 1';
  const summaryBind = access.assignedOnly ? [user.id] : [];

  const [countRow, summaryRow, rows, staffRes] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM Enquiry e WHERE ${where}`).bind(...binds).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN e.status = 'NEW' THEN 1 ELSE 0 END) AS newCount,
              SUM(CASE WHEN e.status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgressCount,
              SUM(CASE WHEN e.notificationStatus = 'FAILED' THEN 1 ELSE 0 END) AS failedNotifications,
              SUM(CASE WHEN e.customerAutoReplyStatus = 'SENT' THEN 1 ELSE 0 END) AS sentAutoReplies
       FROM Enquiry e WHERE ${summaryScope}`,
    )
      .bind(...summaryBind)
      .first<{
        total: number;
        newCount: number | null;
        inProgressCount: number | null;
        failedNotifications: number | null;
        sentAutoReplies: number | null;
      }>(),
    env.DB.prepare(
      `SELECT e.*, a.name AS assignedToName, a.email AS assignedToEmail, b.name AS assignedByName
       FROM Enquiry e
       LEFT JOIN User a ON a.id = e.assignedToId
       LEFT JOIN User b ON b.id = e.assignedById
       WHERE ${where}
       ORDER BY e.createdAt DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(...binds, pageSize, offset)
      .all<EnquiryRow>(),
    access.canAssign
      ? env.DB.prepare(
          `SELECT id, name, email, role FROM User
           WHERE id != 'user-system' AND active = 1 AND accountStatus = 'ACTIVE'
           ORDER BY role ASC, name ASC`,
        ).all<{ id: string; name: string; email: string; role: string }>()
      : Promise.resolve({ results: [] }),
  ]);

  const enquiries = (rows.results ?? []).map((r) => mapEnquiryForClient(r, access.assignedOnly));

  const total = countRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return json({
    enquiries,
    total,
    page: Math.min(page, totalPages),
    pageSize,
    totalPages,
    summary: {
      total: summaryRow?.total ?? 0,
      newCount: summaryRow?.newCount ?? 0,
      inProgressCount: summaryRow?.inProgressCount ?? 0,
      failedNotifications: access.assignedOnly ? 0 : (summaryRow?.failedNotifications ?? 0),
      sentAutoReplies: access.assignedOnly ? 0 : (summaryRow?.sentAutoReplies ?? 0),
    },
    access,
    assignableStaff: staffRes.results ?? [],
  });
}

export async function handleExportEnquiries(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const access = await getEnquiryAccess(env, user);
  if (!access.canView || !access.canExport) {
    return error(403, 'Enquiry export is restricted to authorized administrators.');
  }
  const url = new URL(request.url);
  const { where, binds } = buildEnquiryQueryFilter(url, user, access);

  const rows = await env.DB.prepare(
    `SELECT e.referenceCode, e.source, e.fullName, e.email, e.country_code AS countryCode,
            e.mobile_number AS mobileNumber, e.phone, e.email_verified AS emailVerified,
            e.company, e.service, e.message, e.status, e.notificationStatus,
            e.customerAutoReplyStatus, a.name AS assignedToName, e.notes, e.createdAt
     FROM Enquiry e
     LEFT JOIN User a ON a.id = e.assignedToId
     WHERE ${where}
     ORDER BY e.createdAt DESC
     LIMIT 2000`,
  )
    .bind(...binds)
    .all();

  await audit(env, user.id, 'enquiry.export', 'Enquiry', 'csv', { count: (rows.results ?? []).length });
  return json({ enquiries: rows.results ?? [] });
}

export async function handleGetEnquiryDetail(env: Env, user: SessionUser, enquiryId: string): Promise<Response> {
  const access = await getEnquiryAccess(env, user);
  if (!access.canView) return error(403, 'You do not have permission to view enquiries.');

  const row = await env.DB.prepare(
    `SELECT e.*, a.name AS assignedToName, a.email AS assignedToEmail, b.name AS assignedByName
     FROM Enquiry e
     LEFT JOIN User a ON a.id = e.assignedToId
     LEFT JOIN User b ON b.id = e.assignedById
     WHERE e.id = ?`,
  )
    .bind(enquiryId)
    .first<EnquiryRow>();

  if (!row) return error(404, 'Enquiry not found.');
  if (access.assignedOnly && row.assignedToId !== user.id) {
    return error(403, 'Employees can only access enquiries assigned to them.');
  }

  const logsRes = access.assignedOnly
    ? { results: [] }
    : await env.DB.prepare(
        `SELECT id, kind, provider, authMode, senderEmail, recipientEmails, ccEmails, bccEmails, replyToEmail, subject, status, smtpResponse, errorMessage, createdAt
         FROM EmailDeliveryLog WHERE enquiryId = ? ORDER BY createdAt DESC LIMIT 50`,
      )
        .bind(enquiryId)
        .all();

  await audit(env, user.id, 'enquiry.view_detail', 'Enquiry', enquiryId, {
    referenceCode: row.referenceCode,
    source: row.source,
    assignedOnly: access.assignedOnly,
  });

  return json({
    enquiry: mapEnquiryForClient(row, access.assignedOnly),
    deliveryLogs: logsRes.results ?? [],
  });
}

export async function handleUpdateEnquiry(
  request: Request,
  env: Env,
  user: SessionUser,
  enquiryId: string,
): Promise<Response> {
  const access = await getEnquiryAccess(env, user);
  if (!access.canView) return error(403, 'You do not have permission to view enquiries.');

  const existing = await env.DB.prepare(`SELECT * FROM Enquiry WHERE id = ?`).bind(enquiryId).first<EnquiryRow>();
  if (!existing) return error(404, 'Enquiry not found.');

  if (access.assignedOnly && existing.assignedToId !== user.id) {
    return error(403, 'Employees can only update enquiries assigned to them.');
  }

  const body = await readJson<{
    status?: string;
    notes?: string;
    assignedToId?: string | null;
  }>(request);
  if (!body) return error(400, 'Invalid enquiry update payload.');

  let nextStatus = existing.status;
  if (body.status !== undefined) {
    const candidate = body.status.trim().toUpperCase();
    if (!ENQUIRY_STATUSES.includes(candidate as (typeof ENQUIRY_STATUSES)[number])) {
      return error(400, 'Invalid enquiry status.');
    }
    if (!access.canManage && !(access.assignedOnly && existing.assignedToId === user.id)) {
      return error(403, 'Permission required to update enquiry status.');
    }
    nextStatus = candidate;
  }

  let nextNotes = existing.notes;
  if (body.notes !== undefined) {
    if (!access.canManage && !(access.assignedOnly && existing.assignedToId === user.id)) {
      return error(403, 'Permission required to update enquiry notes.');
    }
    nextNotes = body.notes.replace(/\0/g, '').trim().slice(0, 4000) || null;
  }

  let nextAssignedToId = existing.assignedToId;
  let nextAssignedById = existing.assignedById;
  let nextAssignedAt = existing.assignedAt;
  const now = new Date().toISOString();

  if (body.assignedToId !== undefined && body.assignedToId !== existing.assignedToId) {
    if (!access.canAssign) {
      return error(403, 'Permission required to assign enquiries to employees.');
    }
    if (body.assignedToId === null || body.assignedToId === '') {
      nextAssignedToId = null;
      nextAssignedById = null;
      nextAssignedAt = null;
    } else {
      const targetUser = await env.DB.prepare(
        `SELECT id, name, active, accountStatus FROM User WHERE id = ? AND id != 'user-system'`,
      )
        .bind(body.assignedToId)
        .first<{ id: string; name: string; active: number; accountStatus: string }>();
      if (!targetUser || !targetUser.active || targetUser.accountStatus !== 'ACTIVE') {
        return error(400, 'Assignee must be an active user.');
      }
      nextAssignedToId = targetUser.id;
      nextAssignedById = user.id;
      nextAssignedAt = now;

      await notify(
        env,
        targetUser.id,
        'ENQUIRY_ASSIGNED',
        `Enquiry ${existing.referenceCode} assigned to you`,
        `${user.name} assigned enquiry from ${existing.fullName} (${existing.service}) to you.`,
        existing.id,
        'Enquiry',
      );
    }
  }

  await env.DB.prepare(
    `UPDATE Enquiry
     SET status = ?, notes = ?, assignedToId = ?, assignedById = ?, assignedAt = ?, updatedAt = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(nextStatus, nextNotes, nextAssignedToId, nextAssignedById, nextAssignedAt, now, Date.now(), enquiryId)
    .run();

  await audit(
    env,
    user.id,
    'enquiry.update',
    'Enquiry',
    enquiryId,
    { status: nextStatus, assignedToId: nextAssignedToId },
    {
      eventType: 'System Events',
      previousValue: { status: existing.status, assignedToId: existing.assignedToId },
      newValue: { status: nextStatus, assignedToId: nextAssignedToId },
    },
  );

  return json({ ok: true });
}

export async function handleRetryEnquiryEmail(
  request: Request,
  env: Env,
  user: SessionUser,
  enquiryId: string,
): Promise<Response> {
  const access = await getEnquiryAccess(env, user);
  if (!access.canRetryEmail) {
    return error(403, 'Retrying enquiry email delivery requires administrator or enquiry management permission.');
  }

  const row = await env.DB.prepare(`SELECT * FROM Enquiry WHERE id = ?`).bind(enquiryId).first<EnquiryRow>();
  if (!row) return error(404, 'Enquiry not found.');

  const body = await readJson<{ target?: 'ADMIN' | 'CUSTOMER' | 'BOTH' }>(request);
  const target = body?.target ?? 'ADMIN';
  const sendAdmin = target === 'ADMIN' || target === 'BOTH';
  const sendCustomer = target === 'CUSTOMER' || target === 'BOTH';

  const dispatch = await dispatchEnquiryEmails(env, row, {
    triggeredById: user.id,
    sendAdmin,
    sendCustomer,
  });

  const nextNotif = sendAdmin ? dispatch.notificationStatus : row.notificationStatus;
  const nextAuto = sendCustomer ? dispatch.customerAutoReplyStatus : row.customerAutoReplyStatus;
  const nowDate = new Date();
  const now = nowDate.toISOString();

  await env.DB.prepare(
    `UPDATE Enquiry
     SET notificationStatus = ?, customerAutoReplyStatus = ?, lastDeliveryError = ?, updatedAt = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(nextNotif, nextAuto, dispatch.errorMessage, now, nowDate.getTime(), enquiryId)
    .run();

  await audit(env, user.id, 'enquiry.retry_email', 'Enquiry', enquiryId, {
    referenceCode: row.referenceCode,
    target,
    notificationStatus: nextNotif,
    customerAutoReplyStatus: nextAuto,
  });

  return json({
    ok: nextNotif === 'SENT' || (!sendAdmin && nextAuto === 'SENT'),
    notificationStatus: nextNotif,
    customerAutoReplyStatus: nextAuto,
    message:
      (sendAdmin && nextNotif === 'SENT') || (!sendAdmin && nextAuto === 'SENT')
        ? `Email delivery succeeded for ${row.referenceCode}.`
        : dispatch.errorMessage ?? 'Retry failed. Inspect Email Delivery Logs for details.',
  });
}

export async function handleDownloadEnquiryAttachment(
  env: Env,
  user: SessionUser,
  enquiryId: string,
): Promise<Response> {
  const access = await getEnquiryAccess(env, user);
  if (!access.canView) return error(403, 'You do not have permission to view enquiries.');

  const row = await env.DB.prepare(`SELECT id, assignedToId, metadataJson FROM Enquiry WHERE id = ?`)
    .bind(enquiryId)
    .first<{ id: string; assignedToId: string | null; metadataJson: string }>();
  if (!row) return error(404, 'Enquiry not found.');
  if (access.assignedOnly && row.assignedToId !== user.id) {
    return error(403, 'Employees can only access enquiries assigned to them.');
  }

  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(row.metadataJson || '{}') as Record<string, unknown>;
  } catch {
    meta = {};
  }
  const storageKey = typeof meta.resumeStorageKey === 'string' ? meta.resumeStorageKey : '';
  if (!storageKey.startsWith(`enquiries/resumes/${enquiryId}/`)) {
    return error(404, 'No attachment stored for this enquiry.');
  }

  const obj = await env.MEDIA_BUCKET.get(storageKey);
  if (!obj) return error(404, 'Attachment object not found in R2 storage.');

  const safeName = sanitizeResumeFilename(typeof meta.resumeFilename === 'string' ? meta.resumeFilename : 'resume.pdf');
  const mime =
    typeof meta.resumeMimeType === 'string' && meta.resumeMimeType
      ? meta.resumeMimeType
      : obj.httpMetadata?.contentType || 'application/octet-stream';

  await audit(env, user.id, 'enquiry.download_attachment', 'Enquiry', enquiryId, {
    filename: safeName,
  });

  return new Response(obj.body, {
    headers: {
      'content-type': mime,
      'content-disposition': `attachment; filename="${safeName}"`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'no-store',
    },
  });
}
