'use client';

import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { EmailOtpControl, useEmailOtpRequired } from '@/components/forms/EmailOtpControl';
import { PhoneInputControl } from '@/components/forms/PhoneInputControl';
import { createId, getApplications, jobOpenings, saveApplications } from '@/lib/cms';
import { hasConfiguredCmsApi, submitPublicEnquiry } from '@/lib/cms-client';
import { logClientEvent } from '@/lib/logger';
import { parseAndValidateMobile } from '@/lib/phone';

const MAX_RESUME_BYTES = 2 * 1024 * 1024;
const ALLOWED_RESUME_EXT = /\.(pdf|docx?)$/i;

export function CareersBoard() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { otpRequired } = useEmailOtpRequired();
  const [role, setRole] = useState(jobOpenings[0].title);
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeName, setResumeName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  function chooseRole(roleTitle: string) {
    setRole(roleTitle);
    setStatus('');
    setError('');
    const behavior: ScrollBehavior =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    document.getElementById('application-form')?.scrollIntoView({ behavior, block: 'start' });
  }

  function clearResume() {
    setResumeFile(null);
    setResumeName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleResumeChange(file?: File) {
    if (!file) {
      clearResume();
      return;
    }
    if (!ALLOWED_RESUME_EXT.test(file.name)) {
      setError('Résumé must be a PDF, DOC, or DOCX file.');
      clearResume();
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setError('Résumé file size must be 2 MB or less.');
      clearResume();
      return;
    }
    setError('');
    setResumeFile(file);
    setResumeName(file.name);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const fullName = String(data.fullName ?? '').trim();
    const normalizedEmail = email.trim();
    const note = String(data.note ?? '').trim();
    const appliedRole = String(data.role ?? role);
    const consent = data.consent === 'on';

    if (fullName.length < 2 || !normalizedEmail.includes('@')) {
      setError('Please enter your full name and a valid email address.');
      setStatus('');
      return;
    }
    const phoneCheck = parseAndValidateMobile(countryCode, phone);
    if (!phoneCheck.ok) {
      setError(phoneCheck.error);
      setStatus('');
      return;
    }
    const isEmailVerified = Boolean(emailVerificationToken) && verifiedEmail.trim().toLowerCase() === normalizedEmail.toLowerCase();
    if (otpRequired && !isEmailVerified) {
      setError('Please verify your email address with the Email OTP before submitting.');
      setStatus('');
      return;
    }
    if (!consent) {
      setError('Please confirm consent before submitting your application.');
      setStatus('');
      return;
    }

    let refSuffix = '';
    if (hasConfiguredCmsApi()) {
      setSubmitting(true);
      try {
        const res = await submitPublicEnquiry(
          {
            fullName,
            email: normalizedEmail,
            phone: phoneCheck.formattedPhone,
            mobileNumber: phoneCheck.mobileNumber,
            countryCode: phoneCheck.countryCode,
            service: `Careers: ${appliedRole}`,
            message: note || `Job application for ${appliedRole}${resumeName ? ` (Resume: ${resumeName})` : ''}.`,
            source: 'CAREERS',
            pageUrl: typeof window !== 'undefined' ? window.location.pathname : '/careers',
            consent: true,
            emailVerificationToken: isEmailVerified ? emailVerificationToken : undefined,
            metadata: { appliedRole, resumeName: resumeName || null },
          },
          resumeFile,
        );
        refSuffix = ` ${res.message}`;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to submit application.');
        setStatus('');
        return;
      } finally {
        setSubmitting(false);
      }
    }

    saveApplications([
      {
        id: createId('app'),
        createdAt: new Date().toISOString(),
        fullName,
        email: normalizedEmail,
        phone: phoneCheck.formattedPhone,
        role: appliedRole,
        note,
        resumeName: resumeName || undefined,
      },
      ...getApplications(),
    ]);
    setError('');
    setStatus(`Thank you, ${fullName}. Your application for ${appliedRole} has been recorded.${refSuffix}`);
    logClientEvent('careers.application_submitted', 'Career application submitted cleanly', {
      attributes: { role: appliedRole, hasResume: Boolean(resumeName), countryCode: phoneCheck.countryCode },
    });
    form.reset();
    setEmail('');
    setVerifiedEmail('');
    setEmailVerificationToken('');
    setCountryCode('+91');
    setPhone('');
    clearResume();
  }

  return (
    <>
      <div className="job-list">
        {jobOpenings.map((job) => (
          <article className="job-card" key={job.id}>
            <div>
              <h3>{job.title}</h3>
              <p className="job-meta">{job.meta}</p>
              <p>{job.summary}</p>
            </div>
            <button className="button button-primary button-small" type="button" onClick={() => chooseRole(job.title)}>Apply now <span aria-hidden="true">↗</span></button>
          </article>
        ))}
      </div>

      <form className="form application-form" id="application-form" onSubmit={submit} noValidate>
        <h3>Apply for a role</h3>
        <p>Share your details, verify your email address, and attach your résumé. Applications are sent to the configured contact email receiver.</p>
        <div className="form-grid">
          <label>Full name *<input name="fullName" placeholder="Your name" aria-invalid={Boolean(error) || undefined} /></label>
          <label>Role applying for
            <select name="role" value={role} onChange={(event) => setRole(event.target.value)}>
              {jobOpenings.map((job) => <option key={job.id}>{job.title}</option>)}
            </select>
          </label>
        </div>
        <EmailOtpControl
          email={email}
          onEmailChange={setEmail}
          verifiedEmail={verifiedEmail}
          verificationToken={emailVerificationToken}
          onVerified={(addr, token) => {
            setVerifiedEmail(addr);
            setEmailVerificationToken(token);
          }}
          onResetVerification={() => {
            setVerifiedEmail('');
            setEmailVerificationToken('');
          }}
          otpRequired={otpRequired}
          placeholder="you@email.com"
          hasError={Boolean(error)}
        />
        <PhoneInputControl
          countryCode={countryCode}
          onCountryCodeChange={setCountryCode}
          phone={phone}
          onPhoneChange={setPhone}
          inputName="phone"
          label="Mobile number *"
          hasError={Boolean(error) && !parseAndValidateMobile(countryCode, phone).ok}
        />
        <div className="field-group">
          <span id="careers-resume-label" style={{ color: 'var(--navy)', fontSize: '11px', fontWeight: 700, cursor: 'default' }}>
            Résumé (PDF or DOC, max 2 MB)
          </span>
          <input
            ref={fileInputRef}
            name="resume"
            type="file"
            accept=".pdf,.doc,.docx"
            aria-labelledby="careers-resume-label"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              handleResumeChange(file);
            }}
          />
          <div className="file-picker-box">
            <button
              type="button"
              className="file-picker-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Choose File
            </button>
            <span className="file-picker-name">
              {resumeName || 'No file chosen'}
            </span>
            {resumeName && (
              <button type="button" className="file-picker-clear" onClick={clearResume}>
                Remove
              </button>
            )}
          </div>
        </div>
        <label>Short note<textarea name="note" rows={4} placeholder="Tell us about yourself and your experience." /></label>
        <label className="check">
          <input type="checkbox" name="consent" /> I agree to allow ASPIREA to store and review my application details.
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        {status && <div className="form-success" role="status">{status}</div>}
        <button className="button button-primary" type="submit" disabled={submitting}>
          {submitting ? 'Submitting...' : <>Submit application <span aria-hidden="true">↗</span></>}
        </button>
      </form>
    </>
  );
}
