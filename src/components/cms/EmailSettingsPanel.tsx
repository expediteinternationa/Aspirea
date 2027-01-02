'use client';

import { useCallback, useEffect, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { EmailDeliveryLogRow, EmailSettingView, EmailTemplateRow } from '@/lib/cms-client';

const LOG_STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  SENT: { bg: '#dcfce7', fg: '#166534' },
  FAILED: { bg: '#fee2e2', fg: '#991b1b' },
  SKIPPED: { bg: '#f1f5f9', fg: '#334155' },
};

export function EmailSettingsPanel({ initialSubTab = 'CONFIG' }: { initialSubTab?: 'CONFIG' | 'TEMPLATES' | 'LOGS' }) {
  const [subTab, setSubTab] = useState<'CONFIG' | 'TEMPLATES' | 'LOGS'>(initialSubTab);
  const [setting, setSetting] = useState<EmailSettingView | null>(null);
  const [templates, setTemplates] = useState<EmailTemplateRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Editable config fields
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [encryption, setEncryption] = useState<'STARTTLS' | 'TLS'>('STARTTLS');
  const [authMode, setAuthMode] = useState<'OAUTH2' | 'APP_PASSWORD'>('OAUTH2');
  const [senderEmail, setSenderEmail] = useState('');
  const [senderDisplayName, setSenderDisplayName] = useState('ASPIREA Enquiries');
  const [receiverEmail, setReceiverEmail] = useState('');
  const [additionalReceiverEmails, setAdditionalReceiverEmails] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [bccEmail, setBccEmail] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [subjectTemplate, setSubjectTemplate] = useState('New Enquiry [{{reference}}] from {{name}} — {{service}}');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [customerAutoReplyEnabled, setCustomerAutoReplyEnabled] = useState(true);
  const [emailOtpEnabled, setEmailOtpEnabled] = useState(true);

  // Write-only credential inputs (never prefilled from backend)
  const [oauthClientId, setOauthClientId] = useState('');
  const [oauthClientSecret, setOauthClientSecret] = useState('');
  const [oauthRefreshToken, setOauthRefreshToken] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [testRecipient, setTestRecipient] = useState('');

  // Delivery logs state
  const [logs, setLogs] = useState<EmailDeliveryLogRow[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsPageSize, setLogsPageSize] = useState(10);
  const [logsTotalPages, setLogsTotalPages] = useState(1);
  const [logStatusFilter, setLogStatusFilter] = useState('ALL');
  const [logKindFilter, setLogKindFilter] = useState('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);

  const hydrateFromSettings = (s: EmailSettingView, tpls: EmailTemplateRow[]) => {
    setSetting(s);
    setTemplates(tpls);
    setSmtpHost(s.smtpHost || 'smtp.gmail.com');
    setSmtpPort(s.smtpPort || 587);
    setEncryption(s.encryption || 'STARTTLS');
    setAuthMode(s.authMode || 'OAUTH2');
    setSenderEmail(s.senderEmail || '');
    setSenderDisplayName(s.senderDisplayName || 'ASPIREA Enquiries');
    setReceiverEmail(s.receiverEmail || '');
    setAdditionalReceiverEmails((s.additionalReceiverEmails ?? []).join(', '));
    setCcEmail(s.ccEmail || '');
    setBccEmail(s.bccEmail || '');
    setReplyToEmail(s.replyToEmail || '');
    setSubjectTemplate(s.subjectTemplate || 'New Enquiry [{{reference}}] from {{name}} — {{service}}');
    setNotificationsEnabled(Boolean(s.notificationsEnabled));
    setCustomerAutoReplyEnabled(Boolean(s.customerAutoReplyEnabled));
    setEmailOtpEnabled(s.emailOtpEnabled !== false);
    setOauthClientId(s.oauthClientId || '');
    setOauthClientSecret('');
    setOauthRefreshToken('');
    setAppPassword('');
  };

  const loadConfig = useCallback(async () => {
    setError('');
    try {
      const res = await cms.emailSettings();
      hydrateFromSettings(res.settings, res.templates);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load Email Configuration.');
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await cms.emailLogs({
        status: logStatusFilter,
        kind: logKindFilter,
        q: logSearch.trim() || undefined,
        page: logsPage,
        pageSize: logsPageSize,
      });
      setLogs(res.logs);
      setLogsTotal(res.total);
      setLogsPage(res.page);
      setLogsTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load email delivery logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [logStatusFilter, logKindFilter, logSearch, logsPage, logsPageSize]);

  useEffect(() => {
    let active = true;
    cms
      .emailSettings()
      .then((res) => {
        if (active) hydrateFromSettings(res.settings, res.templates);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load Email Configuration.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (subTab !== 'LOGS') return;
    let active = true;
    cms
      .emailLogs({
        status: logStatusFilter,
        kind: logKindFilter,
        q: logSearch.trim() || undefined,
        page: logsPage,
        pageSize: logsPageSize,
      })
      .then((res) => {
        if (!active) return;
        setLogs(res.logs);
        setLogsTotal(res.total);
        setLogsPage(res.page);
        setLogsTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load email delivery logs.');
      })
      .finally(() => {
        if (active) setLogsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subTab, logStatusFilter, logKindFilter, logSearch, logsPage, logsPageSize]);

  async function saveEmailConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.updateEmailSettings({
        smtpHost: smtpHost.trim(),
        smtpPort,
        encryption,
        authMode,
        senderEmail: senderEmail.trim(),
        senderDisplayName: senderDisplayName.trim(),
        receiverEmail: receiverEmail.trim(),
        additionalReceiverEmails: additionalReceiverEmails.trim(),
        ccEmail: ccEmail.trim(),
        bccEmail: bccEmail.trim(),
        replyToEmail: replyToEmail.trim(),
        subjectTemplate: subjectTemplate.trim(),
        notificationsEnabled,
        customerAutoReplyEnabled,
        emailOtpEnabled,
        oauthClientId: oauthClientId.trim(),
        ...(oauthClientSecret.trim() ? { oauthClientSecret: oauthClientSecret.trim() } : {}),
        ...(oauthRefreshToken.trim() ? { oauthRefreshToken: oauthRefreshToken.trim() } : {}),
        ...(appPassword.trim() ? { appPassword: appPassword.trim() } : {}),
      });
      hydrateFromSettings(res.settings, res.templates);
      setNotice('Gmail email configuration saved securely in Cloudflare D1.');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Failed to save email configuration.');
    } finally {
      setBusy(false);
    }
  }

  async function clearSecret(kind: 'APP_PASSWORD' | 'OAUTH2') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.updateEmailSettings(
        kind === 'APP_PASSWORD' ? { clearAppPassword: true } : { clearOAuthCredentials: true },
      );
      hydrateFromSettings(res.settings, res.templates);
      setNotice(kind === 'APP_PASSWORD' ? 'Saved App Password cleared.' : 'Saved OAuth 2.0 secrets cleared.');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Failed to clear credentials.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTestConnection() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.testSmtpConnection({
        smtpHost: smtpHost.trim(),
        smtpPort,
        encryption,
        authMode,
        senderEmail: senderEmail.trim(),
        oauthClientId: oauthClientId.trim(),
        ...(oauthClientSecret.trim() ? { oauthClientSecret: oauthClientSecret.trim() } : {}),
        ...(oauthRefreshToken.trim() ? { oauthRefreshToken: oauthRefreshToken.trim() } : {}),
        ...(appPassword.trim() ? { appPassword: appPassword.trim() } : {}),
      });
      setSetting((prev) =>
        prev
          ? {
              ...prev,
              lastTestedAt: new Date().toISOString(),
              lastTestStatus: res.ok ? 'SUCCESS' : 'FAILED',
              lastTestMessage: res.message,
            }
          : prev,
      );
      if (res.ok) {
        setNotice(`SMTP Check Passed: ${res.message}`);
      } else {
        setError(`SMTP Connection Failed: ${res.message}`);
      }
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'SMTP connection check failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestEmail() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.sendTestEmail({
        recipientEmail: testRecipient.trim() || receiverEmail.trim(),
        smtpHost: smtpHost.trim(),
        smtpPort,
        encryption,
        authMode,
        senderEmail: senderEmail.trim(),
        senderDisplayName: senderDisplayName.trim(),
        replyToEmail: replyToEmail.trim(),
        oauthClientId: oauthClientId.trim(),
        ...(oauthClientSecret.trim() ? { oauthClientSecret: oauthClientSecret.trim() } : {}),
        ...(oauthRefreshToken.trim() ? { oauthRefreshToken: oauthRefreshToken.trim() } : {}),
        ...(appPassword.trim() ? { appPassword: appPassword.trim() } : {}),
      });
      if (res.ok) {
        setNotice(res.message);
      } else {
        setError(res.message);
      }
      if (subTab === 'LOGS') await loadLogs();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Could not send test email.');
    } finally {
      setBusy(false);
    }
  }

  async function saveTemplate(tpl: EmailTemplateRow) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cms.updateEmailTemplate(tpl.templateKey, {
        subjectTemplate: tpl.subjectTemplate,
        bodyTextTemplate: tpl.bodyTextTemplate,
        bodyHtmlTemplate: tpl.bodyHtmlTemplate,
        enabled: tpl.enabled,
      });
      setNotice(`Template "${tpl.name}" updated.`);
      await loadConfig();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to save template.');
    } finally {
      setBusy(false);
    }
  }

  const startItem = logsTotal === 0 ? 0 : (logsPage - 1) * logsPageSize + 1;
  const endItem = Math.min(logsTotal, logsPage * logsPageSize);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {error && <div className="cms-error" role="alert">{error}</div>}
      {notice && <div className="cms-notice" role="status">{notice}</div>}

      {/* Email Sub-Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[
          { id: 'CONFIG' as const, label: 'Email Configuration' },
          { id: 'TEMPLATES' as const, label: 'Email Templates' },
          { id: 'LOGS' as const, label: 'Email Delivery Logs' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={subTab === tab.id ? 'cms-button' : 'cms-button cms-button-outline'}
            style={{ minHeight: 36, padding: '0 14px', fontSize: 12 }}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'CONFIG' && !setting && (
        <div className="cms-card">
          <p className="cms-empty">Loading Gmail email configuration...</p>
        </div>
      )}

      {subTab === 'CONFIG' && setting && (
        <form onSubmit={saveEmailConfig} className="cms-card" style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2>Gmail Email Configuration</h2>
              <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
                Configure Gmail SMTP (<code>smtp.gmail.com:587</code> STARTTLS), OAuth 2.0 or App Password authentication, receiver routing, and automated acknowledgements without code changes.
              </p>
            </div>
            {setting?.lastTestedAt && (
              <div
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 700,
                  background: setting.lastTestStatus === 'SUCCESS' ? '#dcfce7' : '#fee2e2',
                  color: setting.lastTestStatus === 'SUCCESS' ? '#166534' : '#991b1b',
                }}
              >
                Last SMTP Check: {setting.lastTestStatus} ({setting.lastTestedAt.slice(0, 16).replace('T', ' ')}Z)
              </div>
            )}
          </div>

          {/* SMTP Transport Settings */}
          <div style={{ padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', display: 'grid', gap: 12 }}>
            <strong style={{ fontSize: 12, color: 'var(--navy)', textTransform: 'uppercase' }}>SMTP Server &amp; Encryption</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
              <label className="cms-field" style={{ margin: 0 }}>
                SMTP Provider
                <input value={setting?.provider ?? 'GMAIL'} readOnly aria-label="SMTP Provider" />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                SMTP Host
                <input value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com" />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                SMTP Port
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(Number(e.target.value) || 587)}
                />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                Encryption
                <select value={encryption} onChange={(e) => setEncryption(e.target.value as 'STARTTLS' | 'TLS')}>
                  <option value="STARTTLS">STARTTLS (Port 587)</option>
                  <option value="TLS">TLS / SSL (Port 465)</option>
                </select>
              </label>
            </div>
          </div>

          {/* Gmail Authentication */}
          <div style={{ padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 12, color: 'var(--navy)', textTransform: 'uppercase' }}>
                Gmail Authentication (Encrypted Server-Side · Never Exposed)
              </strong>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {setting?.hasOAuthCredentials && (
                  <span className="cms-tag" style={{ background: '#dcfce7', color: '#166534' }}>OAuth 2.0 Credentials Saved</span>
                )}
                {setting?.hasAppPassword && (
                  <span className="cms-tag" style={{ background: '#dcfce7', color: '#166534' }}>App Password Saved</span>
                )}
                {setting?.usingWorkerSecrets && (
                  <span className="cms-tag" style={{ background: '#dbeafe', color: '#1e40af' }}>Worker Secret Active</span>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: 'var(--navy)', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="authMode"
                  value="OAUTH2"
                  checked={authMode === 'OAUTH2'}
                  onChange={() => setAuthMode('OAUTH2')}
                />
                Gmail OAuth 2.0 (XOAUTH2 — Recommended)
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: 'var(--navy)', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="authMode"
                  value="APP_PASSWORD"
                  checked={authMode === 'APP_PASSWORD'}
                  onChange={() => setAuthMode('APP_PASSWORD')}
                />
                Gmail App Password (2-Step Verification Account)
              </label>
            </div>

            {authMode === 'OAUTH2' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <label className="cms-field" style={{ margin: 0 }}>
                  OAuth 2.0 Client ID
                  <input
                    value={oauthClientId}
                    onChange={(e) => setOauthClientId(e.target.value)}
                    placeholder="xxxx.apps.googleusercontent.com"
                  />
                </label>
                <label className="cms-field" style={{ margin: 0 }}>
                  OAuth 2.0 Client Secret
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={oauthClientSecret}
                    onChange={(e) => setOauthClientSecret(e.target.value)}
                    placeholder={setting?.hasOAuthCredentials ? '•••••••• (Saved — enter to replace)' : 'Enter Client Secret'}
                  />
                </label>
                <label className="cms-field" style={{ margin: 0 }}>
                  OAuth 2.0 Refresh Token
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={oauthRefreshToken}
                    onChange={(e) => setOauthRefreshToken(e.target.value)}
                    placeholder={setting?.hasOAuthCredentials ? '•••••••• (Saved — enter to replace)' : 'Enter Refresh Token (scope https://mail.google.com/)'}
                  />
                </label>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, alignItems: 'end' }}>
                <label className="cms-field" style={{ margin: 0 }}>
                  Gmail App Password (16 characters)
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={appPassword}
                    onChange={(e) => setAppPassword(e.target.value)}
                    placeholder={setting?.hasAppPassword ? '•••••••• (Saved — enter to replace)' : 'xxxx xxxx xxxx xxxx'}
                  />
                </label>
                <p style={{ margin: 0, fontSize: 12, color: '#475569' }}>
                  Requires Google 2-Step Verification and a dedicated 16-character App Password. Stored AES-256-GCM encrypted in D1 or via Worker Secrets.
                </p>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {setting?.hasOAuthCredentials && (
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 11, color: '#991b1b', borderColor: '#fca5a5' }}
                  disabled={busy}
                  onClick={() => void clearSecret('OAUTH2')}
                >
                  Clear Saved OAuth Secrets
                </button>
              )}
              {setting?.hasAppPassword && (
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 11, color: '#991b1b', borderColor: '#fca5a5' }}
                  disabled={busy}
                  onClick={() => void clearSecret('APP_PASSWORD')}
                >
                  Clear Saved App Password
                </button>
              )}
            </div>
          </div>

          {/* Sender, Receivers, Routing & Templates */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            <label className="cms-field" style={{ margin: 0 }}>
              Sender Email (Authenticated Gmail)
              <input type="email" value={senderEmail} onChange={(e) => setSenderEmail(e.target.value)} placeholder="enquiries@aspirea.in" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Sender Display Name
              <input value={senderDisplayName} onChange={(e) => setSenderDisplayName(e.target.value)} placeholder="ASPIREA Enquiries" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Receiver Email (Primary Admin Inbox)
              <input type="email" value={receiverEmail} onChange={(e) => setReceiverEmail(e.target.value)} placeholder="admin-inbox@aspirea.in" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Additional Receiver Emails (Comma-Separated)
              <input
                value={additionalReceiverEmails}
                onChange={(e) => setAdditionalReceiverEmails(e.target.value)}
                placeholder="sales@aspirea.in, projects@aspirea.in"
              />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              CC Email (Optional, Comma-Separated)
              <input value={ccEmail} onChange={(e) => setCcEmail(e.target.value)} placeholder="manager@aspirea.in" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              BCC Email (Optional, Hidden From Headers)
              <input value={bccEmail} onChange={(e) => setBccEmail(e.target.value)} placeholder="audit@aspirea.in" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Reply-To Email (For Auto-Reply &amp; Test Emails)
              <input type="email" value={replyToEmail} onChange={(e) => setReplyToEmail(e.target.value)} placeholder="support@aspirea.in" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Email Subject Template
              <input
                value={subjectTemplate}
                onChange={(e) => setSubjectTemplate(e.target.value)}
                placeholder="New Enquiry [{{reference}}] from {{name}} — {{service}}"
              />
            </label>
          </div>
          <p style={{ margin: '-6px 0 0', fontSize: 11, color: '#475569' }}>
            Note: Admin enquiry notifications automatically set <code>Reply-To</code> to the visitor&apos;s submitted email address so you can reply directly from Gmail. Available variables: <code>{'{{reference}}'}</code>, <code>{'{{name}}'}</code>, <code>{'{{email}}'}</code>, <code>{'{{phone}}'}</code>, <code>{'{{company}}'}</code>, <code>{'{{service}}'}</code>, <code>{'{{source}}'}</code>.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13, color: 'var(--navy)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
              />
              Enable Enquiry Email Notifications
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13, color: 'var(--navy)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={customerAutoReplyEnabled}
                onChange={(e) => setCustomerAutoReplyEnabled(e.target.checked)}
              />
              Enable Customer Auto-Reply Acknowledgement
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13, color: 'var(--navy)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={emailOtpEnabled}
                onChange={(e) => setEmailOtpEnabled(e.target.checked)}
              />
              Require Visitor Email OTP Verification on Enquiries
            </label>
          </div>

          {/* Actions & Test Controls */}
          <div style={{ paddingTop: 8, borderTop: '1px solid #e2e8f0', display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <button type="submit" className="cms-button" disabled={busy}>
                {busy ? 'Saving...' : 'Save Email Settings'}
              </button>
              <button type="button" className="cms-button cms-button-outline" disabled={busy} onClick={() => void handleTestConnection()}>
                Test SMTP Connection
              </button>
              <button type="button" className="cms-button cms-button-outline" onClick={() => setSubTab('LOGS')}>
                View Email Delivery Logs
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <input
                type="email"
                aria-label="Test Email Recipient"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder={receiverEmail || 'Optional recipient for test email...'}
                style={{ minHeight: 38, padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: 7, fontSize: 13, flex: '1 1 220px', minWidth: 0, maxWidth: 320 }}
              />
              <button type="button" className="cms-button cms-button-outline" disabled={busy} onClick={() => void handleSendTestEmail()}>
                Send Test Email
              </button>
            </div>
          </div>
        </form>
      )}

      {subTab === 'TEMPLATES' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {templates.map((tpl) => (
            <div key={tpl.id} className="cms-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <h3 style={{ margin: 0, color: 'var(--navy)' }}>{tpl.name}</h3>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>
                  <input
                    type="checkbox"
                    checked={tpl.enabled}
                    onChange={(e) =>
                      setTemplates((prev) =>
                        prev.map((row) => (row.id === tpl.id ? { ...row, enabled: e.target.checked } : row)),
                      )
                    }
                  />
                  Template Enabled
                </label>
              </div>
              <label className="cms-field" style={{ margin: 0 }}>
                Subject Template
                <input
                  value={tpl.subjectTemplate}
                  onChange={(e) =>
                    setTemplates((prev) =>
                      prev.map((row) => (row.id === tpl.id ? { ...row, subjectTemplate: e.target.value } : row)),
                    )
                  }
                />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                Plain Text Body Template
                <textarea
                  rows={5}
                  value={tpl.bodyTextTemplate}
                  onChange={(e) =>
                    setTemplates((prev) =>
                      prev.map((row) => (row.id === tpl.id ? { ...row, bodyTextTemplate: e.target.value } : row)),
                    )
                  }
                />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                HTML Body Template
                <textarea
                  rows={5}
                  value={tpl.bodyHtmlTemplate}
                  onChange={(e) =>
                    setTemplates((prev) =>
                      prev.map((row) => (row.id === tpl.id ? { ...row, bodyHtmlTemplate: e.target.value } : row)),
                    )
                  }
                />
              </label>
              <div>
                <button type="button" className="cms-button" disabled={busy} onClick={() => void saveTemplate(tpl)}>
                  Save {tpl.name}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'LOGS' && (
        <div className="cms-card" style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ margin: 0 }}>Email Delivery Logs</h2>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#475569' }}>
                Audit trail of SMTP connection checks, enquiry notifications, customer auto-replies, and test emails. Credentials are never logged.
              </p>
            </div>
            <button type="button" className="cms-button cms-button-outline" onClick={() => void loadLogs()}>
              Refresh Logs
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              type="search"
              aria-label="Search email logs"
              value={logSearch}
              onChange={(e) => {
                setLogSearch(e.target.value);
                setLogsPage(1);
              }}
              placeholder="Search recipient, subject, or error..."
              style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, flex: '1 1 200px', minWidth: 0 }}
            />
            <select
              aria-label="Filter email status"
              value={logStatusFilter}
              onChange={(e) => {
                setLogStatusFilter(e.target.value);
                setLogsPage(1);
              }}
              style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
            >
              <option value="ALL">All Statuses</option>
              <option value="SENT">SENT</option>
              <option value="FAILED">FAILED</option>
              <option value="SKIPPED">SKIPPED</option>
            </select>
            <select
              aria-label="Filter email type"
              value={logKindFilter}
              onChange={(e) => {
                setLogKindFilter(e.target.value);
                setLogsPage(1);
              }}
              style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
            >
              <option value="ALL">All Kinds</option>
              <option value="ADMIN_NOTIFICATION">Admin Notification</option>
              <option value="CUSTOMER_AUTO_REPLY">Customer Auto-Reply</option>
              <option value="TEST_EMAIL">Test Email</option>
              <option value="SMTP_CHECK">SMTP Connection Check</option>
            </select>
          </div>

          {logsLoading ? (
            <p className="cms-empty">Loading email delivery logs...</p>
          ) : logs.length === 0 ? (
            <p className="cms-empty">No email delivery logs match the current filters.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: 8 }}>Time</th>
                    <th style={{ padding: 8 }}>Kind / Auth</th>
                    <th style={{ padding: 8 }}>To / CC / Reply-To</th>
                    <th style={{ padding: 8 }}>Subject</th>
                    <th style={{ padding: 8 }}>Status</th>
                    <th style={{ padding: 8 }}>Result / Error</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((row) => {
                    const style = LOG_STATUS_STYLE[row.status] ?? { bg: '#f1f5f9', fg: '#334155' };
                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid #f1f5f9', verticalAlign: 'top' }}>
                        <td style={{ padding: 8, whiteSpace: 'nowrap', color: '#475569' }}>
                          {row.createdAt.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td style={{ padding: 8 }}>
                          <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{row.kind}</div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            {row.authMode} {row.enquiryRef ? `· ${row.enquiryRef}` : ''}
                          </div>
                        </td>
                        <td style={{ padding: 8, maxWidth: 240, wordBreak: 'break-word' }}>
                          <div><strong>To:</strong> {row.recipientEmails || '—'}</div>
                          {row.ccEmails && row.ccEmails !== '[]' && (
                            <div style={{ fontSize: 11, color: '#475569' }}><strong>CC:</strong> {row.ccEmails}</div>
                          )}
                          {row.replyToEmail && (
                            <div style={{ fontSize: 11, color: '#475569' }}><strong>Reply-To:</strong> {row.replyToEmail}</div>
                          )}
                        </td>
                        <td style={{ padding: 8, maxWidth: 220, wordBreak: 'break-word' }}>{row.subject}</td>
                        <td style={{ padding: 8 }}>
                          <span style={{ padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 800, background: style.bg, color: style.fg }}>
                            {row.status}
                          </span>
                        </td>
                        <td style={{ padding: 8, maxWidth: 260, wordBreak: 'break-word', color: row.status === 'FAILED' ? '#991b1b' : '#334155' }}>
                          {row.errorMessage || row.smtpResponse || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 10, borderTop: '1px solid #e2e8f0', fontSize: 12 }}>
            <div style={{ color: '#475569' }}>
              Showing <strong>{startItem}–{endItem}</strong> of <strong>{logsTotal}</strong> email logs · Page <strong>{logsPage}</strong> of <strong>{logsTotalPages}</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>Rows:</span>
                <select
                  aria-label="Email logs per page"
                  value={logsPageSize}
                  onChange={(e) => {
                    setLogsPageSize(Number(e.target.value) || 10);
                    setLogsPage(1);
                  }}
                  style={{ minHeight: 32, padding: '4px 8px', border: '1px solid #cbd5e1', borderRadius: 6 }}
                >
                  {[10, 25, 50, 100].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 10px' }} disabled={logsPage <= 1} onClick={() => setLogsPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 10px' }} disabled={logsPage >= logsTotalPages} onClick={() => setLogsPage((p) => Math.min(logsTotalPages, p + 1))}>
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
