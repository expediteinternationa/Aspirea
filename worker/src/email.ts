import { connect } from 'cloudflare:sockets';
import { isValidEmail } from './security';
import type { Env } from './types';

export type EmailAuthMode = 'OAUTH2' | 'APP_PASSWORD';
export type EmailEncryption = 'STARTTLS' | 'TLS';

export type EmailSecretsPayload = {
  appPassword?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
};

export type EmailSettingRow = {
  id: string;
  websiteId: string;
  provider: string;
  smtpHost: string;
  smtpPort: number;
  encryption: EmailEncryption;
  authMode: EmailAuthMode;
  senderEmail: string;
  senderDisplayName: string;
  receiverEmail: string;
  additionalReceiverEmails: string;
  ccEmail: string;
  bccEmail: string;
  replyToEmail: string;
  subjectTemplate: string;
  notificationsEnabled: number;
  customerAutoReplyEnabled: number;
  emailOtpEnabled: number;
  oauthClientId: string;
  encryptedSecrets: string | null;
  hasAppPassword: number;
  hasOAuthCredentials: number;
  credentialsUpdatedAt: string | null;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  lastTestMessage: string | null;
  updatedById: string | null;
  updatedAt: string;
};

export type EmailTemplateRow = {
  id: string;
  websiteId: string;
  templateKey: 'ADMIN_ENQUIRY_NOTIFICATION' | 'CUSTOMER_AUTO_REPLY';
  name: string;
  subjectTemplate: string;
  bodyTextTemplate: string;
  bodyHtmlTemplate: string;
  enabled: number;
  updatedById: string | null;
  updatedAt: string;
};

export type EnquiryRecordForEmail = {
  id: string;
  referenceCode: string;
  websiteId: string;
  source: string;
  fullName: string;
  email: string;
  phone: string;
  company: string | null;
  service: string;
  message: string;
  metadataJson: string;
  createdAt: string;
};

export type EmailAttachment = {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
};

export type SmtpResult = {
  ok: boolean;
  smtpResponse?: string;
  errorMessage?: string;
};

const SECRET_RE = /(?:pass(?:word)?|secret|token|authorization|auth\s+plain|xoauth2|bearer)\s*[:=]?\s*\S+/gi;

export function sanitizeEmailError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw ?? 'Email delivery error');
  return msg
    .replace(/\r?\n/g, ' ')
    .replace(/AUTH\s+(PLAIN|LOGIN|XOAUTH2)\s+[A-Za-z0-9+/=._-]+/gi, 'AUTH $1 [REDACTED]')
    .replace(SECRET_RE, (m) => `${m.split(/[:=\s]/)[0]} [REDACTED]`)
    .slice(0, 320);
}

export function stripHeaderControls(value: string): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function encodeBase64Bytes(bytes: Uint8Array): string {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const b64 = btoa(bin);
  // Wrap base64 at 76 characters per RFC 2045 for MIME attachments
  return b64.match(/.{1,76}/g)?.join('\r\n') ?? b64;
}

function sanitizeAttachmentFilename(name: string): string {
  const cleaned = stripHeaderControls(name)
    .replace(/[/\\]+/g, '_')
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .trim();
  return (cleaned || 'attachment').slice(0, 120);
}

function encodeHeaderWords(text: string): string {
  const clean = stripHeaderControls(text);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${encodeBase64Utf8(clean)}?=`;
}

function formatMailbox(email: string, displayName?: string): string {
  const cleanEmail = stripHeaderControls(email);
  const cleanName = displayName ? stripHeaderControls(displayName).replace(/"/g, "'") : '';
  if (!cleanName) return cleanEmail;
  if (/^[\x20-\x7E]*$/.test(cleanName)) {
    return `"${cleanName}" <${cleanEmail}>`;
  }
  return `${encodeHeaderWords(cleanName)} <${cleanEmail}>`;
}

export function parseEmailList(raw: unknown): { valid: string[]; invalid: string[] } {
  const items = Array.isArray(raw)
    ? raw.map((v) => String(v ?? ''))
    : typeof raw === 'string'
      ? (() => {
          const trimmed = raw.trim();
          if (trimmed.startsWith('[')) {
            try {
              const parsed = JSON.parse(trimmed);
              if (Array.isArray(parsed)) return parsed.map((v) => String(v ?? ''));
            } catch {
              // fall through to delimiter split
            }
          }
          return trimmed.split(/[\s,;]+/);
        })()
      : [];

  const validSet = new Set<string>();
  const invalid: string[] = [];
  for (const item of items) {
    const clean = stripHeaderControls(item).toLowerCase();
    if (!clean) continue;
    if (isValidEmail(clean)) {
      validSet.add(clean);
    } else {
      invalid.push(clean);
    }
  }
  return { valid: [...validSet], invalid };
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

async function deriveAesKey(env: Env, websiteId: string): Promise<CryptoKey> {
  const material =
    env.EMAIL_ENCRYPTION_KEY?.trim() ||
    env.SESSION_SECRET?.trim() ||
    env.OBSERVABILITY_TOKEN?.trim() ||
    `aspirea-local-kms:${websiteId}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`email-secrets:v1:${websiteId}:${material}`));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptEmailSecrets(env: Env, websiteId: string, secrets: EmailSecretsPayload): Promise<string | null> {
  const normalized: EmailSecretsPayload = {};
  if (secrets.appPassword?.trim()) normalized.appPassword = secrets.appPassword.replace(/\s+/g, '');
  if (secrets.oauthClientSecret?.trim()) normalized.oauthClientSecret = secrets.oauthClientSecret.trim();
  if (secrets.oauthRefreshToken?.trim()) normalized.oauthRefreshToken = secrets.oauthRefreshToken.trim();
  if (Object.keys(normalized).length === 0) return null;

  const key = await deriveAesKey(env, websiteId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(JSON.stringify(normalized));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  return `enc:v1:${toHex(iv)}:${toHex(new Uint8Array(cipherBuf))}`;
}

export async function decryptEmailSecrets(env: Env, websiteId: string, encrypted: string | null | undefined): Promise<EmailSecretsPayload> {
  if (!encrypted || !encrypted.startsWith('enc:v1:')) return {};
  const parts = encrypted.split(':');
  if (parts.length !== 4) return {};
  try {
    const key = await deriveAesKey(env, websiteId);
    const iv = fromHex(parts[2]);
    const cipherBytes = fromHex(parts[3]);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as EmailSecretsPayload;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function resolveEffectiveCredentials(env: Env, setting: EmailSettingRow) {
  const stored = await decryptEmailSecrets(env, setting.websiteId, setting.encryptedSecrets);
  const appPassword = (env.GMAIL_APP_PASSWORD?.trim() || stored.appPassword || '').replace(/\s+/g, '');
  const oauthClientId = env.GMAIL_OAUTH_CLIENT_ID?.trim() || setting.oauthClientId?.trim() || '';
  const oauthClientSecret = env.GMAIL_OAUTH_CLIENT_SECRET?.trim() || stored.oauthClientSecret || '';
  const oauthRefreshToken = env.GMAIL_OAUTH_REFRESH_TOKEN?.trim() || stored.oauthRefreshToken || '';
  return {
    appPassword,
    oauthClientId,
    oauthClientSecret,
    oauthRefreshToken,
    hasEnvAppPassword: Boolean(env.GMAIL_APP_PASSWORD?.trim()),
    hasEnvOAuth: Boolean(
      env.GMAIL_OAUTH_CLIENT_ID?.trim() && env.GMAIL_OAUTH_CLIENT_SECRET?.trim() && env.GMAIL_OAUTH_REFRESH_TOKEN?.trim(),
    ),
  };
}

export function sanitizeEmailSettingForClient(
  setting: EmailSettingRow,
  env: Env,
): Record<string, unknown> {
  const { valid: additional } = parseEmailList(setting.additionalReceiverEmails);
  return {
    id: setting.id,
    websiteId: setting.websiteId,
    provider: setting.provider,
    smtpHost: setting.smtpHost,
    smtpPort: setting.smtpPort,
    encryption: setting.encryption,
    authMode: setting.authMode,
    senderEmail: setting.senderEmail,
    senderDisplayName: setting.senderDisplayName,
    receiverEmail: setting.receiverEmail,
    additionalReceiverEmails: additional,
    ccEmail: setting.ccEmail,
    bccEmail: setting.bccEmail,
    replyToEmail: setting.replyToEmail,
    subjectTemplate: setting.subjectTemplate,
    notificationsEnabled: Boolean(setting.notificationsEnabled),
    customerAutoReplyEnabled: Boolean(setting.customerAutoReplyEnabled),
    emailOtpEnabled: Boolean(setting.emailOtpEnabled ?? 1),
    oauthClientId: setting.oauthClientId,
    hasAppPassword: Boolean(setting.hasAppPassword || env.GMAIL_APP_PASSWORD?.trim()),
    hasOAuthCredentials: Boolean(
      setting.hasOAuthCredentials ||
        (env.GMAIL_OAUTH_CLIENT_ID?.trim() && env.GMAIL_OAUTH_CLIENT_SECRET?.trim() && env.GMAIL_OAUTH_REFRESH_TOKEN?.trim()),
    ),
    usingWorkerSecrets: Boolean(
      env.GMAIL_APP_PASSWORD?.trim() || env.GMAIL_OAUTH_REFRESH_TOKEN?.trim(),
    ),
    credentialsUpdatedAt: setting.credentialsUpdatedAt,
    lastTestedAt: setting.lastTestedAt,
    lastTestStatus: setting.lastTestStatus,
    lastTestMessage: setting.lastTestMessage,
    updatedAt: setting.updatedAt,
  };
}

function buildMimeMessage(opts: {
  senderEmail: string;
  senderDisplayName: string;
  to: string[];
  cc: string[];
  replyTo?: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  attachments?: EmailAttachment[];
}): string {
  const altBoundary = `aspirea_alt_${crypto.randomUUID().replace(/-/g, '')}`;
  const senderDomain = opts.senderEmail.split('@')[1] || 'aspirea.in';
  // Strictly omit BCC from MIME headers so BCC addresses remain invisible to To/Cc recipients.
  const headers: string[] = [
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${stripHeaderControls(senderDomain)}>`,
    'MIME-Version: 1.0',
    `From: ${formatMailbox(opts.senderEmail, opts.senderDisplayName)}`,
    `To: ${opts.to.map((e) => formatMailbox(e)).join(', ')}`,
  ];
  if (opts.cc.length > 0) {
    headers.push(`Cc: ${opts.cc.map((e) => formatMailbox(e)).join(', ')}`);
  }
  if (opts.replyTo && isValidEmail(opts.replyTo)) {
    headers.push(`Reply-To: ${formatMailbox(opts.replyTo)}`);
  }
  headers.push(`Subject: ${encodeHeaderWords(opts.subject)}`);

  const normalizeText = (s: string) => s.replace(/\r?\n/g, '\r\n');
  const altLines = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodeBase64Utf8(normalizeText(opts.textBody)),
    `--${altBoundary}`,
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodeBase64Utf8(normalizeText(opts.htmlBody)),
    `--${altBoundary}--`,
  ];

  const attachments = (opts.attachments ?? []).filter((att) => att.bytes.byteLength > 0);
  let rawMimeLines: string[];

  if (attachments.length === 0) {
    headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
    rawMimeLines = [...headers, '', ...altLines, ''];
  } else {
    const mixedBoundary = `aspirea_mix_${crypto.randomUUID().replace(/-/g, '')}`;
    headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);
    const attachmentLines: string[] = [];
    for (const att of attachments) {
      const safeName = sanitizeAttachmentFilename(att.filename);
      const safeMime = stripHeaderControls(att.contentType) || 'application/octet-stream';
      attachmentLines.push(
        `--${mixedBoundary}`,
        `Content-Type: ${safeMime}; name="${safeName}"`,
        `Content-Disposition: attachment; filename="${safeName}"`,
        'Content-Transfer-Encoding: base64',
        '',
        encodeBase64Bytes(att.bytes),
      );
    }
    rawMimeLines = [
      ...headers,
      '',
      `--${mixedBoundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      ...altLines,
      ...attachmentLines,
      `--${mixedBoundary}--`,
      '',
    ];
  }

  const rawMime = rawMimeLines.join('\r\n');

  // RFC 5321 transparent dot-stuffing
  return rawMime
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

async function fetchGoogleOAuthAccessToken(
  env: Env,
  creds: { oauthClientId: string; oauthClientSecret: string; oauthRefreshToken: string },
): Promise<string> {
  if (!creds.oauthClientId || !creds.oauthClientSecret || !creds.oauthRefreshToken) {
    throw new Error('Gmail OAuth 2.0 Client ID, Client Secret, and Refresh Token are required.');
  }
  const tokenUrl = env.EMAIL_TEST_RELAY_URL
    ? `${env.EMAIL_TEST_RELAY_URL.replace(/\/$/, '')}/oauth2/token`
    : 'https://oauth2.googleapis.com/token';

  const body = new URLSearchParams({
    client_id: creds.oauthClientId,
    client_secret: creds.oauthClientSecret,
    refresh_token: creds.oauthRefreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `OAuth 2.0 token exchange failed (${res.status}).`);
  }
  return data.access_token;
}

class SmtpSocketSession {
  private socket: Socket;
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private buffer = '';
  private decoder = new TextDecoder();
  private encoder = new TextEncoder();

  constructor(socket: Socket) {
    this.socket = socket;
    this.reader = socket.readable.getReader();
    this.writer = socket.writable.getWriter();
  }

  async readReply(): Promise<{ code: number; lines: string[]; raw: string }> {
    const deadline = Date.now() + 15_000;
    while (true) {
      const idx = this.buffer.indexOf('\n');
      if (idx === -1) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error('SMTP server timed out.');
        const chunk = await Promise.race([
          this.reader.read(),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('SMTP server read timeout.')), remaining)),
        ]);
        if (chunk.done) throw new Error('SMTP connection closed unexpectedly.');
        this.buffer += this.decoder.decode(chunk.value, { stream: true });
        continue;
      }

      const collected: string[] = [];
      while (this.buffer.includes('\n')) {
        const nl = this.buffer.indexOf('\n');
        const line = this.buffer.slice(0, nl).replace(/\r$/, '');
        this.buffer = this.buffer.slice(nl + 1);
        collected.push(line);
        const match = /^(\d{3})([ -])/.exec(line);
        if (match && match[2] === ' ') {
          return {
            code: Number.parseInt(match[1], 10),
            lines: collected,
            raw: collected.join(' | '),
          };
        }
      }
    }
  }

  async command(cmd: string, expectedCodes: number[]): Promise<{ code: number; raw: string }> {
    await this.writer.write(this.encoder.encode(`${cmd}\r\n`));
    const reply = await this.readReply();
    if (!expectedCodes.includes(reply.code)) {
      throw new Error(`SMTP ${reply.code}: ${reply.raw}`);
    }
    return { code: reply.code, raw: reply.raw };
  }

  async upgradeStartTls(expectedEhloHost: string, tlsHostname: string) {
    await this.command('STARTTLS', [220]);
    this.writer.releaseLock();
    this.reader.releaseLock();
    this.buffer = '';
    const secureSocket = this.socket.startTls({ expectedServerHostname: tlsHostname });
    await secureSocket.opened;
    this.socket = secureSocket;
    this.reader = secureSocket.readable.getReader();
    this.writer = secureSocket.writable.getWriter();
    await this.command(`EHLO ${expectedEhloHost}`, [250]);
  }

  async writeRawData(dotStuffedBody: string): Promise<{ code: number; raw: string }> {
    await this.writer.write(this.encoder.encode(`${dotStuffedBody}\r\n.\r\n`));
    const reply = await this.readReply();
    if (reply.code !== 250) {
      throw new Error(`SMTP DATA rejected (${reply.code}): ${reply.raw}`);
    }
    return { code: reply.code, raw: reply.raw };
  }

  async close() {
    try {
      await this.writer.write(this.encoder.encode('QUIT\r\n')).catch(() => undefined);
    } finally {
      try {
        this.writer.releaseLock();
      } catch {
        // ignore
      }
      try {
        this.reader.releaseLock();
      } catch {
        // ignore
      }
      await this.socket.close().catch(() => undefined);
    }
  }
}

async function executeGmailSmtp(
  env: Env,
  params: {
    mode: 'CHECK' | 'SEND';
    smtpHost: string;
    smtpPort: number;
    encryption: EmailEncryption;
    authMode: EmailAuthMode;
    senderEmail: string;
    senderDisplayName: string;
    to: string[];
    cc: string[];
    bcc: string[];
    replyTo?: string;
    subject: string;
    textBody: string;
    htmlBody: string;
    attachments?: EmailAttachment[];
    creds: {
      appPassword: string;
      oauthClientId: string;
      oauthClientSecret: string;
      oauthRefreshToken: string;
    };
  },
): Promise<SmtpResult> {
  try {
    if (!params.smtpHost || !params.smtpPort || params.smtpPort < 1 || params.smtpPort > 65535) {
      return { ok: false, errorMessage: 'Invalid SMTP host or port.' };
    }
    if (!isValidEmail(params.senderEmail)) {
      return { ok: false, errorMessage: 'A valid Sender Email is required.' };
    }

    let oauthAccessToken = '';
    if (params.authMode === 'OAUTH2') {
      oauthAccessToken = await fetchGoogleOAuthAccessToken(env, params.creds);
    } else if (!params.creds.appPassword) {
      return { ok: false, errorMessage: 'Gmail App Password is not configured.' };
    }

    const rawMime =
      params.mode === 'SEND'
        ? buildMimeMessage({
            senderEmail: params.senderEmail,
            senderDisplayName: params.senderDisplayName,
            to: params.to,
            cc: params.cc,
            replyTo: params.replyTo,
            subject: params.subject,
            textBody: params.textBody,
            htmlBody: params.htmlBody,
            attachments: params.attachments,
          })
        : '';

    const envelopeRecipients = [...new Set([...params.to, ...params.cc, ...params.bcc])];

    // Isolated E2E test relay branch (only defined via Wrangler `--var` during tests)
    if (env.EMAIL_TEST_RELAY_URL) {
      const relayRes = await fetch(`${env.EMAIL_TEST_RELAY_URL.replace(/\/$/, '')}/smtp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: params.mode,
          smtpHost: params.smtpHost,
          smtpPort: params.smtpPort,
          encryption: params.encryption,
          authMode: params.authMode,
          senderEmail: params.senderEmail,
          senderDisplayName: params.senderDisplayName,
          to: params.to,
          cc: params.cc,
          bcc: params.bcc,
          envelopeRecipients,
          replyTo: params.replyTo ?? null,
          subject: params.subject,
          textBody: params.textBody,
          htmlBody: params.htmlBody,
          rawMime,
          attachments: (params.attachments ?? []).map((a) => ({
            filename: sanitizeAttachmentFilename(a.filename),
            contentType: stripHeaderControls(a.contentType) || 'application/octet-stream',
            sizeBytes: a.bytes.byteLength,
          })),
          authenticatedWithOAuthToken: Boolean(oauthAccessToken),
          authenticatedWithAppPassword: Boolean(params.creds.appPassword),
        }),
      });
      const relayJson = (await relayRes.json().catch(() => ({}))) as { ok?: boolean; smtpResponse?: string; error?: string };
      if (!relayRes.ok || relayJson.ok === false) {
        return { ok: false, errorMessage: sanitizeEmailError(relayJson.error || `SMTP relay rejected (${relayRes.status})`) };
      }
      return {
        ok: true,
        smtpResponse: relayJson.smtpResponse || `250 OK (${params.encryption} ${params.authMode})`,
      };
    }

    // Real Cloudflare Workers TCP/STARTTLS socket transport
    const socket = connect(
      { hostname: params.smtpHost, port: params.smtpPort },
      {
        secureTransport: params.encryption === 'TLS' ? 'on' : 'starttls',
        allowHalfOpen: false,
      },
    );

    await socket.opened;
    const smtp = new SmtpSocketSession(socket);
    try {
      const ehloDomain = stripHeaderControls(params.senderEmail.split('@')[1] || 'aspirea.in');
      const greeting = await smtp.readReply();
      if (greeting.code !== 220) {
        throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.raw}`);
      }
      await smtp.command(`EHLO ${ehloDomain}`, [250]);

      if (params.encryption === 'STARTTLS') {
        await smtp.upgradeStartTls(ehloDomain, params.smtpHost);
      }

      if (params.authMode === 'OAUTH2') {
        const xoauth2 = encodeBase64Utf8(`user=${stripHeaderControls(params.senderEmail)}\u0001auth=Bearer ${oauthAccessToken}\u0001\u0001`);
        const authRes = await smtp.command(`AUTH XOAUTH2 ${xoauth2}`, [235, 334]);
        if (authRes.code === 334) {
          throw new Error('Gmail XOAUTH2 authentication rejected by SMTP server.');
        }
      } else {
        const plain = encodeBase64Utf8(`\u0000${stripHeaderControls(params.senderEmail)}\u0000${params.creds.appPassword}`);
        await smtp.command(`AUTH PLAIN ${plain}`, [235]);
      }

      if (params.mode === 'CHECK') {
        return {
          ok: true,
          smtpResponse: `235 Authenticated to ${params.smtpHost}:${params.smtpPort} via ${params.encryption} (${params.authMode})`,
        };
      }

      await smtp.command(`MAIL FROM:<${stripHeaderControls(params.senderEmail)}>`, [250]);
      for (const rcpt of envelopeRecipients) {
        await smtp.command(`RCPT TO:<${stripHeaderControls(rcpt)}>`, [250, 251]);
      }
      await smtp.command('DATA', [354]);
      const dataReply = await smtp.writeRawData(rawMime);
      return { ok: true, smtpResponse: dataReply.raw.slice(0, 220) };
    } finally {
      await smtp.close();
    }
  } catch (err) {
    return { ok: false, errorMessage: sanitizeEmailError(err) };
  }
}

export async function getOrCreateEmailSettings(env: Env): Promise<{ setting: EmailSettingRow; templates: EmailTemplateRow[] }> {
  let setting = await env.DB.prepare(`SELECT * FROM EmailSetting LIMIT 1`).first<EmailSettingRow>();
  if (!setting) {
    const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
    if (!website) throw new Error('No website row seeded.');
    const id = `email-config-${website.id}`;
    await env.DB.prepare(`INSERT OR IGNORE INTO EmailSetting (id, websiteId) VALUES (?, ?)`).bind(id, website.id).run();
    setting = (await env.DB.prepare(`SELECT * FROM EmailSetting WHERE websiteId = ?`).bind(website.id).first<EmailSettingRow>())!;
  }
  const tplRows = await env.DB.prepare(`SELECT * FROM EmailTemplate WHERE websiteId = ? ORDER BY templateKey ASC`)
    .bind(setting.websiteId)
    .all<EmailTemplateRow>();
  return { setting, templates: tplRows.results ?? [] };
}

function renderTemplateText(template: string, vars: Record<string, string>, htmlMode = false): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => {
    const val = vars[key] ?? '';
    if (!htmlMode) return val;
    const escaped = escapeHtml(val);
    return key === 'message' ? escaped.replace(/\r?\n/g, '<br/>') : escaped;
  });
}

async function insertDeliveryLog(
  env: Env,
  row: {
    enquiryId?: string | null;
    kind: 'ADMIN_NOTIFICATION' | 'CUSTOMER_AUTO_REPLY' | 'TEST_EMAIL' | 'SMTP_CHECK';
    provider: string;
    authMode: EmailAuthMode;
    senderEmail: string;
    recipientEmails: string[];
    ccEmails?: string[];
    bccEmails?: string[];
    replyToEmail?: string | null;
    subject: string;
    status: 'SENT' | 'FAILED' | 'SKIPPED';
    smtpResponse?: string | null;
    errorMessage?: string | null;
    triggeredById?: string | null;
  },
) {
  await env.DB.prepare(
    `INSERT INTO EmailDeliveryLog (id, enquiryId, kind, provider, authMode, senderEmail, recipientEmails, ccEmails, bccEmails, replyToEmail, subject, status, smtpResponse, errorMessage, triggeredById, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      row.enquiryId ?? null,
      row.kind,
      row.provider,
      row.authMode,
      row.senderEmail,
      JSON.stringify(row.recipientEmails),
      JSON.stringify(row.ccEmails ?? []),
      JSON.stringify(row.bccEmails ?? []),
      row.replyToEmail ?? null,
      row.subject,
      row.status,
      row.smtpResponse ?? null,
      row.errorMessage ?? null,
      row.triggeredById ?? null,
      new Date().toISOString(),
    )
    .run();
}

export async function dispatchEnquiryEmails(
  env: Env,
  enquiry: EnquiryRecordForEmail,
  opts: {
    triggeredById?: string | null;
    sendAdmin?: boolean;
    sendCustomer?: boolean;
  } = {},
): Promise<{
  notificationStatus: 'SENT' | 'FAILED' | 'SKIPPED';
  customerAutoReplyStatus: 'SENT' | 'FAILED' | 'SKIPPED';
  errorMessage: string | null;
}> {
  const sendAdminFlag = opts.sendAdmin ?? true;
  const sendCustomerFlag = opts.sendCustomer ?? true;
  const { setting, templates } = await getOrCreateEmailSettings(env);
  const creds = await resolveEffectiveCredentials(env, setting);

  const adminTpl = templates.find((t) => t.templateKey === 'ADMIN_ENQUIRY_NOTIFICATION');
  const customerTpl = templates.find((t) => t.templateKey === 'CUSTOMER_AUTO_REPLY');

  const vars: Record<string, string> = {
    reference: enquiry.referenceCode,
    name: enquiry.fullName,
    email: enquiry.email || 'Not provided',
    phone: enquiry.phone || 'Not provided',
    company: enquiry.company || 'Not specified',
    service: enquiry.service || 'General Enquiry',
    source: enquiry.source,
    message: enquiry.message,
    submittedAt: enquiry.createdAt,
  };

  const { valid: primaryRec } = parseEmailList(setting.receiverEmail);
  const { valid: additionalRecs } = parseEmailList(setting.additionalReceiverEmails);
  const toRecipients = [...new Set([...primaryRec, ...additionalRecs])];
  const { valid: ccRecipients } = parseEmailList(setting.ccEmail);
  const { valid: bccRecipients } = parseEmailList(setting.bccEmail);

  let notificationStatus: 'SENT' | 'FAILED' | 'SKIPPED' = 'SKIPPED';
  let customerAutoReplyStatus: 'SENT' | 'FAILED' | 'SKIPPED' = 'SKIPPED';
  let lastError: string | null = null;

  if (sendAdminFlag) {
    const rawSubjTpl = setting.subjectTemplate || adminTpl?.subjectTemplate || 'New Enquiry [{{reference}}] from {{name}}';
    const subject = stripHeaderControls(renderTemplateText(rawSubjTpl, vars, false));

    if (!setting.notificationsEnabled || (adminTpl && !adminTpl.enabled)) {
      await insertDeliveryLog(env, {
        enquiryId: enquiry.id,
        kind: 'ADMIN_NOTIFICATION',
        provider: setting.provider,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        recipientEmails: toRecipients,
        ccEmails: ccRecipients,
        bccEmails: bccRecipients,
        replyToEmail: isValidEmail(enquiry.email) ? enquiry.email : setting.replyToEmail || null,
        subject,
        status: 'SKIPPED',
        errorMessage: 'Admin email notifications are disabled.',
        triggeredById: opts.triggeredById ?? null,
      });
    } else if (!isValidEmail(setting.senderEmail) || toRecipients.length === 0) {
      notificationStatus = 'FAILED';
      lastError = 'Sender Email or Primary Receiver Email is not configured in Email Configuration.';
      await insertDeliveryLog(env, {
        enquiryId: enquiry.id,
        kind: 'ADMIN_NOTIFICATION',
        provider: setting.provider,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        recipientEmails: toRecipients,
        ccEmails: ccRecipients,
        bccEmails: bccRecipients,
        replyToEmail: isValidEmail(enquiry.email) ? enquiry.email : setting.replyToEmail || null,
        subject,
        status: 'FAILED',
        errorMessage: lastError,
        triggeredById: opts.triggeredById ?? null,
      });
    } else {
      const textBody = renderTemplateText(
        adminTpl?.bodyTextTemplate || 'Reference: {{reference}}\nName: {{name}}\nEmail: {{email}}\nPhone: {{phone}}\nService: {{service}}\n\n{{message}}',
        vars,
        false,
      );
      const htmlBody = renderTemplateText(
        adminTpl?.bodyHtmlTemplate || '<p><strong>{{name}}</strong> ({{email}}): {{message}}</p>',
        vars,
        true,
      );
      // Step 6: Set Reply-To to visitor's email so administrator can reply directly
      const visitorReplyTo = isValidEmail(enquiry.email) ? enquiry.email : setting.replyToEmail || setting.senderEmail;

      const adminAttachments: EmailAttachment[] = [];
      try {
        const parsedMeta = JSON.parse(enquiry.metadataJson || '{}') as Record<string, unknown>;
        const storageKey = typeof parsedMeta.resumeStorageKey === 'string' ? parsedMeta.resumeStorageKey : '';
        if (storageKey.startsWith('enquiries/resumes/')) {
          const obj = await env.MEDIA_BUCKET.get(storageKey);
          if (obj) {
            const bytes = new Uint8Array(await obj.arrayBuffer());
            if (bytes.byteLength > 0) {
              const filename =
                typeof parsedMeta.resumeFilename === 'string' && parsedMeta.resumeFilename.trim()
                  ? parsedMeta.resumeFilename.trim()
                  : 'resume.pdf';
              const contentType =
                typeof parsedMeta.resumeMimeType === 'string' && parsedMeta.resumeMimeType.trim()
                  ? parsedMeta.resumeMimeType.trim()
                  : obj.httpMetadata?.contentType || 'application/octet-stream';
              adminAttachments.push({ filename, contentType, bytes });
            }
          }
        }
      } catch {
        // Attachment metadata unreadable or bucket unavailable; proceed without failing notification
      }

      const res = await executeGmailSmtp(env, {
        mode: 'SEND',
        smtpHost: setting.smtpHost,
        smtpPort: setting.smtpPort,
        encryption: setting.encryption,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        senderDisplayName: setting.senderDisplayName,
        to: toRecipients,
        cc: ccRecipients,
        bcc: bccRecipients,
        replyTo: visitorReplyTo,
        subject,
        textBody,
        htmlBody,
        attachments: adminAttachments,
        creds,
      });

      notificationStatus = res.ok ? 'SENT' : 'FAILED';
      if (!res.ok) lastError = res.errorMessage ?? 'Admin email notification failed.';

      await insertDeliveryLog(env, {
        enquiryId: enquiry.id,
        kind: 'ADMIN_NOTIFICATION',
        provider: setting.provider,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        recipientEmails: toRecipients,
        ccEmails: ccRecipients,
        bccEmails: bccRecipients,
        replyToEmail: visitorReplyTo,
        subject,
        status: notificationStatus,
        smtpResponse: res.smtpResponse ?? null,
        errorMessage: res.errorMessage ?? null,
        triggeredById: opts.triggeredById ?? null,
      });
    }
  }

  if (sendCustomerFlag && setting.customerAutoReplyEnabled && (!customerTpl || customerTpl.enabled) && isValidEmail(enquiry.email)) {
    const custSubj = stripHeaderControls(
      renderTemplateText(customerTpl?.subjectTemplate || 'We received your enquiry [{{reference}}] — ASPIREA', vars, false),
    );
    const custText = renderTemplateText(
      customerTpl?.bodyTextTemplate || 'Dear {{name}},\n\nThank you for contacting ASPIREA regarding {{service}}. Reference: {{reference}}.',
      vars,
      false,
    );
    const custHtml = renderTemplateText(
      customerTpl?.bodyHtmlTemplate || '<p>Dear {{name}},</p><p>We received your enquiry ({{reference}}).</p>',
      vars,
      true,
    );
    if (!isValidEmail(setting.senderEmail)) {
      customerAutoReplyStatus = 'FAILED';
      await insertDeliveryLog(env, {
        enquiryId: enquiry.id,
        kind: 'CUSTOMER_AUTO_REPLY',
        provider: setting.provider,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        recipientEmails: [enquiry.email],
        replyToEmail: setting.replyToEmail || null,
        subject: custSubj,
        status: 'FAILED',
        errorMessage: 'Sender Email is not configured.',
        triggeredById: opts.triggeredById ?? null,
      });
    } else {
      const autoReplyTo = isValidEmail(setting.replyToEmail) ? setting.replyToEmail : setting.senderEmail;
      const res = await executeGmailSmtp(env, {
        mode: 'SEND',
        smtpHost: setting.smtpHost,
        smtpPort: setting.smtpPort,
        encryption: setting.encryption,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        senderDisplayName: setting.senderDisplayName,
        to: [enquiry.email],
        cc: [],
        bcc: [],
        replyTo: autoReplyTo,
        subject: custSubj,
        textBody: custText,
        htmlBody: custHtml,
        creds,
      });
      customerAutoReplyStatus = res.ok ? 'SENT' : 'FAILED';
      await insertDeliveryLog(env, {
        enquiryId: enquiry.id,
        kind: 'CUSTOMER_AUTO_REPLY',
        provider: setting.provider,
        authMode: setting.authMode,
        senderEmail: setting.senderEmail,
        recipientEmails: [enquiry.email],
        replyToEmail: autoReplyTo,
        subject: custSubj,
        status: customerAutoReplyStatus,
        smtpResponse: res.smtpResponse ?? null,
        errorMessage: res.errorMessage ?? null,
        triggeredById: opts.triggeredById ?? null,
      });
    }
  }

  return { notificationStatus, customerAutoReplyStatus, errorMessage: lastError };
}

export async function runSmtpConnectionTest(
  env: Env,
  actorId: string,
  override?: {
    smtpHost?: string;
    smtpPort?: number;
    encryption?: EmailEncryption;
    authMode?: EmailAuthMode;
    senderEmail?: string;
    oauthClientId?: string;
    oauthClientSecret?: string;
    oauthRefreshToken?: string;
    appPassword?: string;
  },
): Promise<SmtpResult> {
  const { setting } = await getOrCreateEmailSettings(env);
  const stored = await resolveEffectiveCredentials(env, setting);

  const authMode = override?.authMode ?? setting.authMode;
  const smtpHost = stripHeaderControls(override?.smtpHost || setting.smtpHost || 'smtp.gmail.com');
  const smtpPort = Number(override?.smtpPort || setting.smtpPort || 587);
  const encryption = override?.encryption ?? setting.encryption ?? 'STARTTLS';
  const senderEmail = stripHeaderControls(override?.senderEmail ?? setting.senderEmail);
  const creds = {
    appPassword: override?.appPassword?.trim() ? override.appPassword.replace(/\s+/g, '') : stored.appPassword,
    oauthClientId: override?.oauthClientId?.trim() || stored.oauthClientId,
    oauthClientSecret: override?.oauthClientSecret?.trim() || stored.oauthClientSecret,
    oauthRefreshToken: override?.oauthRefreshToken?.trim() || stored.oauthRefreshToken,
  };

  const result = await executeGmailSmtp(env, {
    mode: 'CHECK',
    smtpHost,
    smtpPort,
    encryption,
    authMode,
    senderEmail,
    senderDisplayName: setting.senderDisplayName,
    to: [],
    cc: [],
    bcc: [],
    subject: 'SMTP Connection Test',
    textBody: '',
    htmlBody: '',
    creds,
  });

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE EmailSetting SET lastTestedAt = ?, lastTestStatus = ?, lastTestMessage = ?, updatedAt = ? WHERE id = ?`,
  )
    .bind(now, result.ok ? 'SUCCESS' : 'FAILED', result.ok ? result.smtpResponse ?? 'Connected' : result.errorMessage ?? 'Failed', now, setting.id)
    .run();

  await insertDeliveryLog(env, {
    kind: 'SMTP_CHECK',
    provider: setting.provider,
    authMode,
    senderEmail,
    recipientEmails: [],
    subject: `SMTP Connection Check (${smtpHost}:${smtpPort})`,
    status: result.ok ? 'SENT' : 'FAILED',
    smtpResponse: result.smtpResponse ?? null,
    errorMessage: result.errorMessage ?? null,
    triggeredById: actorId,
  });

  return result;
}

export async function sendAdminTestEmail(
  env: Env,
  actorId: string,
  recipientOverride?: string,
  override?: {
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
  },
): Promise<SmtpResult & { recipient?: string }> {
  const { setting } = await getOrCreateEmailSettings(env);
  const stored = await resolveEffectiveCredentials(env, setting);

  const authMode = override?.authMode ?? setting.authMode;
  const smtpHost = stripHeaderControls(override?.smtpHost || setting.smtpHost || 'smtp.gmail.com');
  const smtpPort = Number(override?.smtpPort || setting.smtpPort || 587);
  const encryption = override?.encryption ?? setting.encryption ?? 'STARTTLS';
  const senderEmail = stripHeaderControls(override?.senderEmail ?? setting.senderEmail);
  const senderDisplayName = stripHeaderControls(override?.senderDisplayName ?? setting.senderDisplayName ?? 'ASPIREA Enquiries');
  const { valid: defaultReceivers } = parseEmailList(setting.receiverEmail);
  const { valid: overrideRecs, invalid } = parseEmailList(recipientOverride ?? '');
  if (recipientOverride?.trim() && invalid.length > 0) {
    return { ok: false, errorMessage: `Invalid test recipient email: ${invalid.join(', ')}` };
  }
  const targets = overrideRecs.length > 0 ? overrideRecs : defaultReceivers;
  if (targets.length === 0) {
    return { ok: false, errorMessage: 'Specify a Receiver Email or Test Recipient before sending a test email.' };
  }

  const creds = {
    appPassword: override?.appPassword?.trim() ? override.appPassword.replace(/\s+/g, '') : stored.appPassword,
    oauthClientId: override?.oauthClientId?.trim() || stored.oauthClientId,
    oauthClientSecret: override?.oauthClientSecret?.trim() || stored.oauthClientSecret,
    oauthRefreshToken: override?.oauthRefreshToken?.trim() || stored.oauthRefreshToken,
  };

  const replyTo = stripHeaderControls(override?.replyToEmail ?? setting.replyToEmail ?? '') || senderEmail;
  const subject = `ASPIREA Gmail SMTP Test Email (${new Date().toISOString().slice(0, 19)}Z)`;
  const textBody = `This is a test email from ASPIREA Admin Dashboard (${smtpHost}:${smtpPort}, ${encryption}, ${authMode}).\nSender: ${senderEmail}\nReply-To: ${replyTo}`;
  const htmlBody = `<h2>ASPIREA Gmail Configuration Test</h2><p>Your Gmail SMTP configuration verified cleanly.</p><ul><li><strong>Host:</strong> ${escapeHtml(smtpHost)}:${smtpPort} (${escapeHtml(encryption)})</li><li><strong>Auth Mode:</strong> ${escapeHtml(authMode)}</li><li><strong>Sender:</strong> ${escapeHtml(senderEmail)}</li><li><strong>Reply-To:</strong> ${escapeHtml(replyTo)}</li></ul>`;

  const result = await executeGmailSmtp(env, {
    mode: 'SEND',
    smtpHost,
    smtpPort,
    encryption,
    authMode,
    senderEmail,
    senderDisplayName,
    to: targets,
    cc: [],
    bcc: [],
    replyTo,
    subject,
    textBody,
    htmlBody,
    creds,
  });

  await insertDeliveryLog(env, {
    kind: 'TEST_EMAIL',
    provider: setting.provider,
    authMode,
    senderEmail,
    recipientEmails: targets,
    replyToEmail: replyTo,
    subject,
    status: result.ok ? 'SENT' : 'FAILED',
    smtpResponse: result.smtpResponse ?? null,
    errorMessage: result.errorMessage ?? null,
    triggeredById: actorId,
  });

  return { ...result, recipient: targets.join(', ') };
}

export async function sendVisitorOtpEmail(
  env: Env,
  toEmail: string,
  otpCode: string,
): Promise<{ configured: boolean; sent: boolean; errorMessage?: string }> {
  const { setting } = await getOrCreateEmailSettings(env);
  const creds = await resolveEffectiveCredentials(env, setting);

  const hasValidCreds =
    setting.authMode === 'APP_PASSWORD'
      ? Boolean(creds.appPassword)
      : Boolean(creds.oauthClientId && creds.oauthClientSecret && creds.oauthRefreshToken);

  if (!isValidEmail(setting.senderEmail) || !hasValidCreds) {
    return { configured: false, sent: false };
  }

  const replyTo = isValidEmail(setting.replyToEmail) ? setting.replyToEmail : setting.senderEmail;
  const subject = 'Your ASPIREA Email Verification OTP';
  const textBody = `Your 6-digit email verification code for submitting your ASPIREA enquiry is: ${otpCode}\n\nThis OTP expires in 10 minutes. If you did not request this code, you can ignore this message.`;
  const htmlBody = `<h2>Verify Your Email Address — ASPIREA</h2><p>Use the following one-time verification code to submit your enquiry:</p><p style="font-size:28px;font-weight:800;letter-spacing:6px;color:#0b3f7a;margin:16px 0;">${escapeHtml(otpCode)}</p><p>This verification code expires in <strong>10 minutes</strong>.</p>`;

  const res = await executeGmailSmtp(env, {
    mode: 'SEND',
    smtpHost: setting.smtpHost,
    smtpPort: setting.smtpPort,
    encryption: setting.encryption,
    authMode: setting.authMode,
    senderEmail: setting.senderEmail,
    senderDisplayName: setting.senderDisplayName,
    to: [toEmail],
    cc: [],
    bcc: [],
    replyTo,
    subject,
    textBody,
    htmlBody,
    creds,
  });

  return {
    configured: true,
    sent: res.ok,
    errorMessage: res.errorMessage,
  };
}

export async function sendPasswordResetEmail(
  env: Env,
  opts: { toEmail: string; recipientName: string; resetUrl: string; expiresMinutes?: number },
): Promise<{ configured: boolean; sent: boolean; errorMessage?: string }> {
  const { setting } = await getOrCreateEmailSettings(env);
  const creds = await resolveEffectiveCredentials(env, setting);

  const hasValidCreds =
    setting.authMode === 'APP_PASSWORD'
      ? Boolean(creds.appPassword)
      : Boolean(creds.oauthClientId && creds.oauthClientSecret && creds.oauthRefreshToken);

  if (!isValidEmail(setting.senderEmail) || !hasValidCreds) {
    return { configured: false, sent: false };
  }

  const expiresMinutes = opts.expiresMinutes ?? 60;
  const replyTo = isValidEmail(setting.replyToEmail) ? setting.replyToEmail : setting.senderEmail;
  const subject = 'Reset Your ASPIREA CMS Password';
  const safeName = stripHeaderControls(opts.recipientName || 'Team Member');
  const textBody = `Hello ${safeName},\n\nWe received a request to reset your ASPIREA CMS password.\nOpen the link below to set a new password (valid for ${expiresMinutes} minutes):\n\n${opts.resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`;
  const htmlBody = `<h2>ASPIREA CMS — Password Reset Request</h2><p>Hello ${escapeHtml(safeName)},</p><p>We received a request to reset your ASPIREA CMS password. Click the button below to choose a new password (valid for <strong>${expiresMinutes} minutes</strong>):</p><p style="margin:22px 0;"><a href="${escapeHtml(opts.resetUrl)}" style="display:inline-block;padding:12px 22px;background:#0b3f7a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Reset Password</a></p><p style="font-size:12px;color:#475569;">Or copy this link into your browser:<br/><a href="${escapeHtml(opts.resetUrl)}">${escapeHtml(opts.resetUrl)}</a></p><p style="font-size:12px;color:#64748b;">If you did not request this reset, you can ignore this email.</p>`;

  const res = await executeGmailSmtp(env, {
    mode: 'SEND',
    smtpHost: setting.smtpHost,
    smtpPort: setting.smtpPort,
    encryption: setting.encryption,
    authMode: setting.authMode,
    senderEmail: setting.senderEmail,
    senderDisplayName: setting.senderDisplayName,
    to: [opts.toEmail],
    cc: [],
    bcc: [],
    replyTo,
    subject,
    textBody,
    htmlBody,
    creds,
  });

  return {
    configured: true,
    sent: res.ok,
    errorMessage: res.errorMessage,
  };
}
