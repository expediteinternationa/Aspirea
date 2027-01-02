'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { EmailOtpControl, useEmailOtpRequired } from '@/components/forms/EmailOtpControl';
import { PhoneInputControl } from '@/components/forms/PhoneInputControl';
import { contactSchema } from '@/lib/validation';
import { createId, getEnquiries, saveEnquiries } from '@/lib/cms';
import { hasConfiguredCmsApi, submitPublicEnquiry } from '@/lib/cms-client';
import { logClientEvent } from '@/lib/logger';
import { parseAndValidateMobile } from '@/lib/phone';
import { services } from '@/data/site';

export function ContactForm({ source = 'CONTACT_US' }: { source?: 'CONTACT_US' | 'CONSULTATION_MODAL' }) {
  const { otpRequired } = useEmailOtpRequired();
  const [status, setStatus] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const phoneCheck = parseAndValidateMobile(countryCode, phone);
    const result = contactSchema.safeParse({
      ...data,
      email,
      phone: phoneCheck.ok ? phoneCheck.mobileNumber : phone,
      consent: data.consent === 'on',
    });
    const nextErrors = result.success ? [] : result.error.issues.map((issue) => issue.message);
    if (!phoneCheck.ok && !nextErrors.some((msg) => msg.toLowerCase().includes('mobile') || msg.toLowerCase().includes('phone'))) {
      nextErrors.push(phoneCheck.error);
    } else if (!phoneCheck.ok) {
      const idx = nextErrors.findIndex((msg) => msg.toLowerCase().includes('mobile') || msg.toLowerCase().includes('phone'));
      if (idx >= 0) nextErrors[idx] = phoneCheck.error;
    }

    const isEmailVerified = Boolean(emailVerificationToken) && verifiedEmail.trim().toLowerCase() === email.trim().toLowerCase();
    if (otpRequired && !isEmailVerified) {
      nextErrors.push('Please verify your email address with the OTP before submitting.');
    }

    if (nextErrors.length > 0 || !phoneCheck.ok) {
      setErrors(nextErrors);
      setStatus('');
      return;
    }

    const payload = {
      fullName: String(data.fullName ?? '').trim(),
      email: email.trim(),
      phone: phoneCheck.formattedPhone,
      mobileNumber: phoneCheck.mobileNumber,
      countryCode: phoneCheck.countryCode,
      company: String(data.company ?? '').trim(),
      service: String(data.service ?? 'General Enquiry').trim(),
      message: String(data.message ?? '').trim(),
      source,
      pageUrl: typeof window !== 'undefined' ? window.location.pathname : '/contact',
      consent: true,
      emailVerificationToken: isEmailVerified ? emailVerificationToken : undefined,
    };

    setSubmitting(true);
    setErrors([]);
    try {
      let message = 'Enquiry saved. Our team will contact you shortly.';
      if (hasConfiguredCmsApi()) {
        const res = await submitPublicEnquiry(payload);
        message = res.message;
      }
      saveEnquiries([
        {
          id: createId('enq'),
          createdAt: new Date().toISOString(),
          fullName: payload.fullName,
          email: payload.email,
          phone: payload.phone,
          company: payload.company,
          service: payload.service,
          message: payload.message,
        },
        ...getEnquiries(),
      ]);
      setStatus(message);
      logClientEvent('form.contact_submitted', 'Contact enquiry submitted cleanly', {
        attributes: { service: payload.service, source, emailVerified: isEmailVerified, countryCode: payload.countryCode },
      });
      form.reset();
      setEmail('');
      setVerifiedEmail('');
      setEmailVerificationToken('');
      setCountryCode('+91');
      setPhone('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit enquiry right now.';
      setErrors([msg]);
      setStatus('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <label>Full name *<input name="fullName" placeholder="Your name" /></label>
        <label>Company name<input name="company" placeholder="Company (optional)" /></label>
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
        hasError={errors.length > 0 && !(Boolean(emailVerificationToken) && verifiedEmail.trim().toLowerCase() === email.trim().toLowerCase())}
      />
      <div className="form-grid">
        <PhoneInputControl
          countryCode={countryCode}
          onCountryCodeChange={setCountryCode}
          phone={phone}
          onPhoneChange={setPhone}
          inputName="phone"
          label="Mobile number *"
          hasError={errors.length > 0 && !parseAndValidateMobile(countryCode, phone).ok}
        />
        <label>Service required
          <select name="service">
            {services.map((service) => (
              <option key={service.slug}>{service.title}</option>
            ))}
          </select>
        </label>
      </div>
      <label>Tell us about your project *<textarea name="message" rows={5} placeholder="A short brief helps us prepare." /></label>
      <label className="check"><input type="checkbox" name="consent" /> I agree to be contacted about this enquiry.</label>
      {errors.length > 0 && <div className="form-error" role="alert">{errors.map((error) => <div key={error}>{error}</div>)}</div>}
      {status && <div className="form-success" role="status">{status}</div>}
      <button className="button button-primary" type="submit" disabled={submitting}>
        {submitting ? 'Submitting enquiry...' : <>Submit enquiry <span aria-hidden="true">↗</span></>}
      </button>
    </form>
  );
}
