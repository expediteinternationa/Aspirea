'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { CmsUser, Role } from '@/lib/cms-client';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'expired';

type Props = {
  portal: 'admin' | 'cmsaspirea';
  initialNotice?: string;
  onAuthenticated: (user: CmsUser) => void;
};

function evaluateStrength(password: string): { score: number; label: string; color: string; checks: { ok: boolean; text: string }[] } {
  const checks = [
    { ok: password.length >= 8, text: '8+ characters' },
    { ok: /[A-Z]/.test(password), text: 'Uppercase letter' },
    { ok: /[a-z]/.test(password), text: 'Lowercase letter' },
    { ok: /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password), text: 'Number or symbol' },
  ];
  const score = checks.filter((c) => c.ok).length;
  const label = score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';
  const color = score <= 1 ? '#b91c1c' : score === 2 ? '#b45309' : score === 3 ? '#1d4ed8' : '#15803d';
  return { score, label, color, checks };
}

function clearResetTokenFromUrl() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.has('resetToken')) {
    url.searchParams.delete('resetToken');
    const clean = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', clean);
  }
}

export function AuthPortal({ portal, initialNotice = '', onAuthenticated }: Props) {
  const [resetToken, setResetToken] = useState(() =>
    typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('resetToken') ?? '') : '',
  );
  const [mode, setMode] = useState<AuthMode>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('resetToken') ? 'reset' : 'login',
  );
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [requestedRole, setRequestedRole] = useState<Role>('EMPLOYEE');
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [regPassword, setRegPassword] = useState('');
  const [resetPw, setResetPw] = useState('');
  const [expiredEmail, setExpiredEmail] = useState('');
  const [expiredCurrentPw, setExpiredCurrentPw] = useState('');
  const [expiredNewPw, setExpiredNewPw] = useState('');
  const [expiredDays, setExpiredDays] = useState(90);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(initialNotice);
  const [statusBanner, setStatusBanner] = useState<'PENDING_APPROVAL' | 'DISABLED' | 'REJECTED' | null>(null);

  const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  const activePw = mode === 'register' ? regPassword : mode === 'expired' ? expiredNewPw : resetPw;
  const strength = evaluateStrength(activePw);

  const switchMode = (next: AuthMode) => {
    if (next !== 'reset') {
      setResetToken('');
      clearResetTokenFromUrl();
    }
    setMode(next);
    setError('');
    setNotice('');
    setStatusBanner(null);
  };

  async function submitLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get('email') ?? '').trim();
    const password = String(fd.get('password') ?? '');
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    setStatusBanner(null);
    try {
      const res = await cms.login(email, password, rememberMe);
      onAuthenticated(res.user);
    } catch (err) {
      if (err instanceof CmsError) {
        if (err.extra?.code === 'PASSWORD_EXPIRED') {
          setExpiredEmail(email);
          setExpiredCurrentPw(password);
          setExpiredDays(
            typeof err.extra?.passwordExpiryDays === 'number' ? err.extra.passwordExpiryDays : 90,
          );
          setMode('expired');
          setError('');
          setNotice('');
          return;
        }
        const st = err.extra?.accountStatus;
        if (st === 'PENDING_APPROVAL' || st === 'DISABLED' || st === 'REJECTED') {
          setStatusBanner(st);
        }
        setError(err.status === 401 ? 'Email or password is incorrect.' : err.message);
      } else {
        setError(
          err instanceof Error && /fetch|network|connect|abort|timeout|operation/i.test(`${err.name} ${err.message}`)
            ? 'Unable to reach the authentication server. Verify the CMS Worker API is running and reachable.'
            : 'Sign-in failed.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);
    const name = String(fd.get('name') ?? '').trim();
    const username = (usernameInput || String(fd.get('username') ?? '')).trim().toLowerCase();
    const email = String(fd.get('email') ?? '').trim();
    const phone = String(fd.get('phone') ?? '').trim();
    const department = String(fd.get('department') ?? '').trim();
    const password = String(fd.get('password') ?? '');
    const confirmPassword = String(fd.get('confirmPassword') ?? '');

    if (name.length < 2) return setError('Full name is required.');
    if (!isValidEmail(email)) return setError('Please enter a valid email address.');
    const resolvedUsername = username || `${email.split('@')[0].replace(/[^a-z0-9_-]/g, '') || 'user'}`;
    if (!/^[a-z0-9_.-]{3,40}$/.test(resolvedUsername)) {
      return setError('Username must be 3-40 characters (letters, digits, dot, underscore, or hyphen).');
    }
    if (strength.score < 4) return setError('Please satisfy all password strength requirements.');
    if (password !== confirmPassword) return setError('Passwords do not match.');

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.register({
        name,
        username: resolvedUsername,
        email,
        password,
        confirmPassword,
        requestedRole,
        phone,
        department,
      });
      setNotice(res.message);
      setRegPassword('');
      setUsernameInput('');
      setUsernameTouched(false);
      setRequestedRole('EMPLOYEE');
      formEl.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  }

  async function submitForgot(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get('email') ?? '').trim();
    if (!isValidEmail(email)) return setError('Enter a valid email address.');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.forgotPassword(email, portal);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset request.');
    } finally {
      setBusy(false);
    }
  }

  async function submitReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get('password') ?? '');
    const confirmPassword = String(fd.get('confirmPassword') ?? '');
    if (!resetToken) {
      return setError('Your password reset link is missing or invalid. Request a new link via Forgot password.');
    }
    if (strength.score < 4) return setError('Please satisfy all password strength requirements.');
    if (password !== confirmPassword) return setError('Passwords do not match.');

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.resetPassword({ token: resetToken, password, confirmPassword });
      setResetPw('');
      setResetToken('');
      clearResetTokenFromUrl();
      setMode('login');
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  }

  async function submitExpired(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get('email') ?? '').trim();
    const currentPassword = String(fd.get('currentPassword') ?? '');
    const newPassword = String(fd.get('newPassword') ?? '');
    const confirmPassword = String(fd.get('confirmPassword') ?? '');
    if (!isValidEmail(email)) return setError('Enter a valid email address.');
    if (!currentPassword) return setError('Enter your expired password.');
    if (strength.score < 4) return setError('Please satisfy all password strength requirements.');
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.changeExpiredPassword({
        email,
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setExpiredEmail('');
      setExpiredCurrentPw('');
      setExpiredNewPw('');
      setMode('login');
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setBusy(false);
    }
  }

  const cardHeader = (() => {
    if (mode === 'forgot') {
      return {
        title: 'Forgot password?',
        sub: 'Enter your registered email address and we will send you a password reset link.',
      };
    }
    if (mode === 'reset') {
      return {
        title: 'Create a new password',
        sub: 'Set and save your new password below, then sign in with your updated credentials.',
      };
    }
    if (mode === 'expired') {
      return {
        title: 'Update expired password',
        sub: `Passwords rotate every ${expiredDays} days (3 months) for workspace security.`,
      };
    }
    if (mode === 'register') {
      return {
        title: 'Welcome to ASPIREA',
        sub: 'Create your CMS account. Access is enabled once reviewed and approved.',
      };
    }
    return portal === 'admin'
      ? {
          title: 'Sign in to ASPIREA CMS',
          sub: 'Admin control center for users, permissions, publishing, and governance.',
        }
      : {
          title: 'Welcome to ASPIREA',
          sub: 'Sign in with your workspace email to collaborate across pages, blogs, and enquiries.',
        };
  })();

  return (
    <section className="cms-auth-stage">
      <div className={`cms-auth-card ${mode === 'register' ? 'cms-auth-card-wide' : ''}`}>
        <div className="cms-auth-head">
          <span className="cms-auth-pill">{portal === 'admin' ? 'ADMIN Portal' : 'ASPIREA Workspace'}</span>
          <h1 className="cms-auth-title">{cardHeader.title}</h1>
          <p className="cms-auth-sub">{cardHeader.sub}</p>
        </div>

        {portal === 'cmsaspirea' && (mode === 'login' || mode === 'register') && (
          <div className="cms-auth-segmented" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`cms-auth-seg-btn ${mode === 'login' ? 'is-active' : ''}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`cms-auth-seg-btn ${mode === 'register' ? 'is-active' : ''}`}
            >
              Register
            </button>
          </div>
        )}

        {statusBanner === 'PENDING_APPROVAL' && (
          <div style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: 12.5 }}>
            <strong>Account Awaiting Approval:</strong> Your registration is pending administrator review.
          </div>
        )}
        {statusBanner === 'DISABLED' && (
          <div style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 12.5 }}>
            <strong>Account Disabled:</strong> {error}
          </div>
        )}
        {error && statusBanner !== 'DISABLED' && <div className="cms-error" role="alert">{error}</div>}
        {notice && <div className="cms-notice" role="status">{notice}</div>}

        {mode === 'login' && (
          <form onSubmit={submitLogin} className="cms-auth-form" noValidate>
            <div className="cms-auth-input-wrap">
              <span className="cms-auth-input-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="m22 7-10 6L2 7" />
                </svg>
              </span>
              <input
                name="email"
                type="email"
                autoComplete="username"
                aria-label="Email address"
                placeholder="Email"
                required
              />
            </div>

            <div className="cms-auth-input-wrap">
              <span className="cms-auth-input-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
              <input
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                aria-label="Password"
                placeholder="Password"
                required
              />
              <button
                type="button"
                className="cms-auth-eye-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((s) => !s)}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                )}
              </button>
            </div>

            <div className="cms-auth-meta-row">
              <label className="cms-auth-remember">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                <span>Remember me (30 days)</span>
              </label>
              <button type="button" className="cms-auth-forgot-link" onClick={() => switchMode('forgot')}>
                Forgot password?
              </button>
            </div>

            <button className="cms-auth-cta" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign In'}
            </button>

            <div className="cms-auth-divider">
              <span>{portal === 'admin' ? 'Employee & Sub-Admin Access' : 'ADMIN Portal'}</span>
            </div>
            <p className="cms-auth-switch-note">
              {portal === 'admin' ? (
                <>
                  Sub-Admin or Employee? <a href="/cmsaspirea/">Sign in or register at /cmsaspirea</a>
                </>
              ) : (
                <>
                  Admin? <a href="/admin/">Sign in at /admin</a>
                </>
              )}
            </p>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={submitRegister} noValidate>
            <fieldset role="radiogroup" aria-label="REGISTER AS" style={{ border: 0, margin: '0 0 14px', padding: 0 }}>
              <legend style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)', marginBottom: 6 }}>
                REGISTER AS <span style={{ color: '#b91c1c' }}>*</span>
              </legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {([
                  { value: 'ADMIN', label: 'Admin' },
                  { value: 'SUB_ADMIN', label: 'Sub-Admin' },
                  { value: 'EMPLOYEE', label: 'Employee' },
                ] as const).map((opt) => {
                  const selected = requestedRole === opt.value;
                  return (
                    <label
                      key={opt.value}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '9px 6px',
                        borderRadius: 9,
                        border: selected ? '2px solid var(--blue)' : '1px solid #cbd5e1',
                        background: selected ? '#eef5fd' : '#fff',
                        color: selected ? 'var(--navy)' : '#334155',
                        fontSize: 12,
                        fontWeight: selected ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name="requestedRole"
                        value={opt.value}
                        checked={selected}
                        onChange={() => setRequestedRole(opt.value)}
                        style={{ margin: 0 }}
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="cms-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="cms-field">
                Full Name
                <input name="name" type="text" autoComplete="name" placeholder="Jane Doe" required />
              </label>
              <label className="cms-field">
                Username
                <input
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="jane.doe"
                  value={usernameInput}
                  onChange={(e) => {
                    setUsernameTouched(true);
                    setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''));
                  }}
                  required
                />
              </label>
            </div>
            <label className="cms-field">
              Email Address
              <input
                name="email"
                type="email"
                autoComplete="email"
                placeholder="jane@aspirea.in"
                onChange={(e) => {
                  if (!usernameTouched) {
                    const base = e.target.value.split('@')[0]?.toLowerCase().replace(/[^a-z0-9_.-]/g, '') ?? '';
                    setUsernameInput(base.length >= 3 ? base : base ? `${base}-user` : '');
                  }
                }}
                required
              />
            </label>
            <div className="cms-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="cms-field">
                Phone (optional)
                <input name="phone" type="tel" autoComplete="tel" placeholder="10-digit mobile number" />
              </label>
              <label className="cms-field">
                Department (optional)
                <input name="department" type="text" placeholder="Design / EPC" />
              </label>
            </div>
            <label className="cms-field">
              Password
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  style={{ flex: 1 }}
                  required
                />
                <button type="button" className="cms-button cms-button-outline" onClick={() => setShowPassword((s) => !s)} style={{ minWidth: 68 }}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            {regPassword && <PasswordStrengthMeter strength={strength} />}
            <label className="cms-field">
              Confirm Password
              <input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required />
            </label>
            <button className="cms-auth-cta" type="submit" disabled={busy}>
              {busy ? 'Creating account…' : 'Create Account'}
            </button>
            <p style={{ margin: '12px 0 0', fontSize: 11.5, color: '#64748b', textAlign: 'center' }}>
              All registrations enter Pending Approval and receive role permissions only after approval.
            </p>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={submitForgot} className="cms-auth-form" noValidate>
            <div className="cms-auth-input-wrap">
              <span className="cms-auth-input-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="m22 7-10 6L2 7" />
                </svg>
              </span>
              <input name="email" type="email" autoComplete="email" aria-label="Registered Email Address" placeholder="Enter your registered email" required />
            </div>
            <button className="cms-auth-cta" type="submit" disabled={busy}>
              {busy ? 'Sending reset link…' : 'Send Reset Link'}
            </button>
            <button type="button" className="cms-auth-secondary-btn" onClick={() => switchMode('login')}>
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={submitReset} className="cms-auth-form" noValidate>
            <label className="cms-field">
              New Password
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={resetPw}
                  onChange={(e) => setResetPw(e.target.value)}
                  style={{ flex: 1 }}
                  required
                />
                <button type="button" className="cms-button cms-button-outline" onClick={() => setShowPassword((s) => !s)} style={{ minWidth: 68 }}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            {resetPw && <PasswordStrengthMeter strength={strength} />}
            <label className="cms-field">
              Confirm New Password
              <input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required />
            </label>
            <button className="cms-auth-cta" type="submit" disabled={busy}>
              {busy ? 'Saving password…' : 'Save New Password'}
            </button>
            <button type="button" className="cms-auth-secondary-btn" onClick={() => switchMode('login')}>
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'expired' && (
          <form onSubmit={submitExpired} className="cms-auth-form" noValidate>
            <div style={{ marginBottom: 4, padding: '12px 14px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: 12.5 }}>
              Your password has expired after {expiredDays} days (3 months). Set a new password to continue.
            </div>
            <label className="cms-field">
              Email Address
              <input name="email" type="email" value={expiredEmail} onChange={(e) => setExpiredEmail(e.target.value)} required />
            </label>
            <label className="cms-field">
              Current Expired Password
              <input name="currentPassword" type="password" value={expiredCurrentPw} onChange={(e) => setExpiredCurrentPw(e.target.value)} required />
            </label>
            <label className="cms-field">
              New Password
              <input name="newPassword" type="password" value={expiredNewPw} onChange={(e) => setExpiredNewPw(e.target.value)} required />
            </label>
            {expiredNewPw && <PasswordStrengthMeter strength={strength} />}
            <label className="cms-field">
              Confirm New Password
              <input name="confirmPassword" type="password" required />
            </label>
            <button className="cms-auth-cta" type="submit" disabled={busy}>
              {busy ? 'Saving password…' : 'Save New Password'}
            </button>
            <button type="button" className="cms-auth-secondary-btn" onClick={() => switchMode('login')}>
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

function PasswordStrengthMeter({ strength }: { strength: ReturnType<typeof evaluateStrength> }) {
  return (
    <div style={{ margin: '-4px 0 12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
        <span style={{ color: '#475569' }}>Password strength</span>
        <strong style={{ color: strength.color }}>{strength.label}</strong>
      </div>
      <div style={{ height: 5, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginBottom: 6 }}>
        <div style={{ width: `${(strength.score / 4) * 100}%`, height: '100%', background: strength.color, transition: 'width .2s' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 10.5 }}>
        {strength.checks.map((c) => (
          <span key={c.text} style={{ color: c.ok ? '#15803d' : '#475569' }}>
            {c.ok ? '✓' : '○'} {c.text}
          </span>
        ))}
      </div>
    </div>
  );
}
