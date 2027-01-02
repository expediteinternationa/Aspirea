'use client';

import { useId } from 'react';
import { COUNTRY_PHONE_RULES, sanitizePhoneTextInput } from '@/lib/phone';

export function PhoneInputControl({
  countryCode,
  onCountryCodeChange,
  phone,
  onPhoneChange,
  inputName = 'phone',
  label = 'Mobile number *',
  hasError = false,
  compact = false,
}: {
  countryCode: string;
  onCountryCodeChange: (code: string) => void;
  phone: string;
  onPhoneChange: (val: string) => void;
  inputName?: string;
  label?: string;
  hasError?: boolean;
  compact?: boolean;
}) {
  const uid = useId();
  const inputId = `${uid}-mobile`;
  const activeRule = COUNTRY_PHONE_RULES.find((r) => r.code === countryCode) ?? COUNTRY_PHONE_RULES[0];

  return (
    <div className={compact ? 'calc-phone-pair' : 'field-group'}>
      {!compact && <label htmlFor={inputId}>{label}</label>}
      <div className="phone-input-row">
        <select
          name="countryCode"
          aria-label="Country code"
          className="phone-country-select"
          value={countryCode}
          onChange={(e) => onCountryCodeChange(e.target.value)}
        >
          {COUNTRY_PHONE_RULES.map((rule) => (
            <option key={rule.code} value={rule.code}>
              {rule.label}
            </option>
          ))}
        </select>
        <input
          id={inputId}
          name={inputName}
          type="tel"
          autoComplete="tel-national"
          inputMode="tel"
          placeholder={activeRule.placeholder}
          aria-label={compact ? label : undefined}
          aria-invalid={hasError || undefined}
          value={phone}
          onChange={(e) => onPhoneChange(sanitizePhoneTextInput(e.target.value, countryCode === 'INTL'))}
        />
      </div>
    </div>
  );
}
