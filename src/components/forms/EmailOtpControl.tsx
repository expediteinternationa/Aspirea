'use client';

import { useEffect, useId, useState } from 'react';
import {
  fetchPublicEmailOtpRequired,
  hasConfiguredCmsApi,
  sendEnquiryEmailOtp,
  verifyEnquiryEmailOtp,
} from '@/lib/cms-client';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function generateLocalPreviewOtp() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

/**
 * Fetches whether Admin has enabled mandatory Email OTP Verification for enquiries.
 */
export function useEmailOtpRequired(): { otpRequired: boolean; loaded: boolean } {
  const [otpRequired, setOtpRequired] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicEmailOtpRequired().then((required) => {
      if (!active) return;
      setOtpRequired(required);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return { otpRequired, loaded };
}

export function EmailOtpControl({
  email,
  onEmailChange,
  verifiedEmail,
  verificationToken,
  onVerified,
  onResetVerification,
  otpRequired,
  label = 'Email address *',
  placeholder = 'you@company.com',
  compact = false,
  hasError = false,
}: {
  email: string;
  onEmailChange: (value: string) => void;
  verifiedEmail: string;
  verificationToken: string;
  onVerified: (verifiedAddr: string, token: string) => void;
  onResetVerification: () => void;
  otpRequired: boolean;
  label?: string;
  placeholder?: string;
  compact?: boolean;
  hasError?: boolean;
}) {
  const uid = useId();
  const emailInputId = `${uid}-email`;
  const otpInputId = `${uid}-email-otp`;
  const [challengeId, setChallengeId] = useState('');
  const [challengedEmail, setChallengedEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [localFallbackOtp, setLocalFallbackOtp] = useState('');
  const [serverDemoOtp, setServerDemoOtp] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'EMAIL' | 'LOCAL_DEMO' | ''>('');
  const [busy, setBusy] = useState(false);
  const [otpError, setOtpError] = useState('');

  const normalizedEmail = email.trim().toLowerCase();
  const isVerified = Boolean(verificationToken) && verifiedEmail.trim().toLowerCase() === normalizedEmail;

  function handleEmailEdit(nextVal: string) {
    onEmailChange(nextVal);
    if (nextVal.trim().toLowerCase() !== verifiedEmail.trim().toLowerCase()) {
      onResetVerification();
    }
    if (nextVal.trim().toLowerCase() !== challengedEmail) {
      setOtpSent(false);
      setChallengeId('');
      setOtpInput('');
      setServerDemoOtp('');
      setLocalFallbackOtp('');
      setDeliveryMode('');
      setOtpError('');
    }
  }

  async function handleSendOtp() {
    if (!EMAIL_RE.test(normalizedEmail)) {
      setOtpError('Enter a valid email address first to receive the OTP.');
      return;
    }
    setBusy(true);
    setOtpError('');
    try {
      if (!hasConfiguredCmsApi()) {
        const otp = generateLocalPreviewOtp();
        setChallengeId('local-static-otp');
        setChallengedEmail(normalizedEmail);
        setOtpSent(true);
        setOtpInput('');
        setLocalFallbackOtp(otp);
        setServerDemoOtp(otp);
        setDeliveryMode('LOCAL_DEMO');
        return;
      }

      const res = await sendEnquiryEmailOtp(normalizedEmail);
      if (!res.otpRequired) {
        onVerified(normalizedEmail, 'email-otp-disabled-by-admin');
        setOtpSent(false);
        return;
      }
      setChallengeId(res.challengeId || '');
      setChallengedEmail(normalizedEmail);
      setOtpSent(true);
      setOtpInput('');
      setLocalFallbackOtp('');
      setServerDemoOtp(res.demoOtp || '');
      setDeliveryMode(res.delivery === 'LOCAL_DEMO' ? 'LOCAL_DEMO' : 'EMAIL');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Unable to send Email OTP right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp() {
    const cleanOtp = otpInput.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setOtpError('Enter the 6-digit OTP sent to your email address.');
      return;
    }
    setBusy(true);
    setOtpError('');
    try {
      if (!hasConfiguredCmsApi()) {
        if (cleanOtp === localFallbackOtp && normalizedEmail === challengedEmail) {
          onVerified(normalizedEmail, `local-verified-${cleanOtp}`);
          setOtpSent(false);
          setOtpError('');
        } else {
          setOtpError('The Email OTP entered does not match. Please try again.');
        }
        return;
      }

      const res = await verifyEnquiryEmailOtp({
        challengeId,
        email: normalizedEmail,
        otp: cleanOtp,
      });
      onVerified(res.email, res.verificationToken);
      setOtpSent(false);
      setServerDemoOtp('');
      setOtpError('');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'The Email OTP entered does not match.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? 'calc-email-otp' : 'field-group'}>
      {!compact && <label htmlFor={emailInputId}>{label}</label>}
      <div className="otp-row">
        <input
          id={emailInputId}
          name="email"
          type="email"
          autoComplete="email"
          placeholder={placeholder}
          aria-label={compact ? label : undefined}
          aria-invalid={hasError || Boolean(otpError && !isVerified) || undefined}
          value={email}
          onChange={(e) => handleEmailEdit(e.target.value)}
        />
        {otpRequired && !isVerified && (
          <button
            className="button button-outline button-small"
            type="button"
            disabled={busy}
            onClick={() => void handleSendOtp()}
          >
            {busy ? 'Sending...' : otpSent ? 'Resend OTP' : 'Send Email OTP'}
          </button>
        )}
      </div>

      {otpRequired && otpSent && !isVerified && (
        <>
          {deliveryMode === 'LOCAL_DEMO' && serverDemoOtp ? (
            <p className="otp-demo" role="status">
              Local preview Email OTP for <b>{challengedEmail}</b>: <b>{serverDemoOtp}</b>
            </p>
          ) : (
            <p className="otp-demo" role="status">
              A 6-digit verification OTP has been emailed to <b>{challengedEmail}</b>. Check your inbox and enter it below.
            </p>
          )}
          <div className="otp-row">
            <input
              id={otpInputId}
              name="emailOtp"
              aria-label="Enter Email OTP"
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter 6-digit Email OTP"
              aria-invalid={Boolean(otpError) || undefined}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <button
              className="button button-primary button-small"
              type="button"
              disabled={busy}
              onClick={() => void handleVerifyOtp()}
            >
              {busy ? 'Verifying...' : 'Verify Email OTP'}
            </button>
          </div>
        </>
      )}

      {otpRequired && isVerified && (
        <p className="otp-status verified" role="status">
          ✓ Email address verified
        </p>
      )}
      {otpError && (
        <p className="otp-status" role="alert">
          {otpError}
        </p>
      )}
    </div>
  );
}
