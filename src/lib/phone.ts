export type CountryPhoneRule = {
  code: string;
  iso: string;
  label: string;
  placeholder: string;
  pattern: RegExp;
  hint: string;
};

export const COUNTRY_PHONE_RULES: CountryPhoneRule[] = [
  {
    code: '+91',
    iso: 'IN',
    label: 'IN (+91)',
    placeholder: '10-digit mobile number',
    pattern: /^[6-9]\d{9}$/,
    hint: 'Enter a valid 10-digit Indian mobile number starting with 6–9.',
  },
  {
    code: '+1',
    iso: 'US',
    label: 'US/CA (+1)',
    placeholder: '10-digit mobile number',
    pattern: /^[2-9]\d{9}$/,
    hint: 'Enter a valid 10-digit US/Canada mobile number.',
  },
  {
    code: '+44',
    iso: 'GB',
    label: 'UK (+44)',
    placeholder: 'e.g. 07911123456',
    pattern: /^0?\d{10}$/,
    hint: 'Enter a valid UK mobile number (e.g. 07911123456 or 7911123456).',
  },
  {
    code: '+971',
    iso: 'AE',
    label: 'UAE (+971)',
    placeholder: 'e.g. 0501234567',
    pattern: /^0?5\d{8}$/,
    hint: 'Enter a valid 9–10 digit UAE mobile number (e.g. 0501234567).',
  },
  {
    code: '+65',
    iso: 'SG',
    label: 'SG (+65)',
    placeholder: '8-digit mobile number',
    pattern: /^[89]\d{7}$/,
    hint: 'Enter a valid 8-digit Singapore mobile number starting with 8 or 9.',
  },
  {
    code: '+61',
    iso: 'AU',
    label: 'AU (+61)',
    placeholder: 'e.g. 0412345678',
    pattern: /^0?4\d{8}$/,
    hint: 'Enter a valid Australian mobile number (e.g. 0412345678).',
  },
  {
    code: '+966',
    iso: 'SA',
    label: 'SA (+966)',
    placeholder: 'e.g. 0501234567',
    pattern: /^0?5\d{8}$/,
    hint: 'Enter a valid Saudi Arabia mobile number (e.g. 0501234567).',
  },
  {
    code: '+974',
    iso: 'QA',
    label: 'QA (+974)',
    placeholder: '8-digit mobile number',
    pattern: /^[3567]\d{7}$/,
    hint: 'Enter a valid 8-digit Qatar mobile number.',
  },
  {
    code: '+49',
    iso: 'DE',
    label: 'DE (+49)',
    placeholder: '10–12 digit mobile number',
    pattern: /^0?\d{10,11}$/,
    hint: 'Enter a valid German mobile number (10–12 digits).',
  },
  {
    code: '+33',
    iso: 'FR',
    label: 'FR (+33)',
    placeholder: 'e.g. 0612345678',
    pattern: /^0?[67]\d{8}$/,
    hint: 'Enter a valid French mobile number (e.g. 0612345678).',
  },
  {
    code: '+880',
    iso: 'BD',
    label: 'BD (+880)',
    placeholder: 'e.g. 01712345678',
    pattern: /^0?1\d{9}$/,
    hint: 'Enter a valid Bangladesh mobile number (e.g. 01712345678).',
  },
  {
    code: '+94',
    iso: 'LK',
    label: 'LK (+94)',
    placeholder: 'e.g. 0712345678',
    pattern: /^0?7\d{8}$/,
    hint: 'Enter a valid Sri Lanka mobile number (e.g. 0712345678).',
  },
  {
    code: 'INTL',
    iso: 'INTL',
    label: 'International (+)',
    placeholder: '+countrycode & number',
    pattern: /^\d{7,15}$/,
    hint: 'Enter a valid international number (7–15 digits, or include +country code).',
  },
];

const SORTED_EXPLICIT_CODES = COUNTRY_PHONE_RULES.filter((r) => r.code !== 'INTL').sort(
  (a, b) => b.code.length - a.code.length,
);

export type ValidatedPhone = {
  ok: true;
  countryCode: string;
  mobileNumber: string;
  formattedPhone: string;
  telHref: string;
};

export type InvalidPhone = {
  ok: false;
  error: string;
};

/**
 * Normalizes user mobile input while strictly preserving leading zeros as TEXT.
 */
export function sanitizePhoneTextInput(raw: string, allowPlus = false): string {
  const trimmed = raw.trim();
  if (allowPlus && trimmed.startsWith('+')) {
    return `+${trimmed.slice(1).replace(/\D/g, '').slice(0, 18)}`;
  }
  return trimmed.replace(/[\s\-().]+/g, '').replace(/(?!^)\+/g, '');
}

/**
 * Validates and splits a country code + subscriber mobile number while preserving
 * leading zeros (e.g. UK `07911123456`) and international E.164 codes.
 */
export function parseAndValidateMobile(
  rawCountryCode: string | undefined | null,
  rawPhoneInput: string | undefined | null,
): ValidatedPhone | InvalidPhone {
  const selectedCode = (rawCountryCode ?? '+91').trim() || '+91';
  const cleaned = (rawPhoneInput ?? '').trim().replace(/[\s\-().]+/g, '');
  if (!cleaned) {
    return { ok: false, error: 'Please enter your mobile number.' };
  }

  let effectiveCode = selectedCode;
  let subscriberDigits = cleaned;

  // Support pasting a full +CC... number directly into the mobile input
  if (cleaned.startsWith('+')) {
    const matchedPrefix = SORTED_EXPLICIT_CODES.find((rule) => cleaned.startsWith(rule.code));
    if (matchedPrefix) {
      effectiveCode = matchedPrefix.code;
      subscriberDigits = cleaned.slice(matchedPrefix.code.length).replace(/\D/g, '');
    } else {
      const genericMatch = cleaned.match(/^(\+\d{1,3})(\d{6,15})$/);
      if (!genericMatch) {
        return { ok: false, error: 'Enter a valid international number including country code (e.g. +81 9012345678).' };
      }
      effectiveCode = genericMatch[1];
      subscriberDigits = genericMatch[2];
      return {
        ok: true,
        countryCode: effectiveCode,
        mobileNumber: subscriberDigits,
        formattedPhone: `${effectiveCode} ${subscriberDigits}`,
        telHref: `${effectiveCode}${subscriberDigits}`,
      };
    }
  } else {
    if (!/^\d+$/.test(cleaned)) {
      return { ok: false, error: 'Mobile number must contain digits only.' };
    }
    subscriberDigits = cleaned;
  }

  if (effectiveCode === 'INTL') {
    if (!/^\d{7,15}$/.test(subscriberDigits)) {
      return { ok: false, error: 'Enter a valid international number (7–15 digits, optionally prefixed with +country code).' };
    }
    return {
      ok: true,
      countryCode: 'INTL',
      mobileNumber: subscriberDigits,
      formattedPhone: subscriberDigits,
      telHref: subscriberDigits,
    };
  }

  const rule = COUNTRY_PHONE_RULES.find((r) => r.code === effectiveCode);
  if (!rule) {
    // Unknown explicit country code like +81 validated as generic E.164
    if (/^\+\d{1,4}$/.test(effectiveCode) && /^\d{6,15}$/.test(subscriberDigits)) {
      return {
        ok: true,
        countryCode: effectiveCode,
        mobileNumber: subscriberDigits,
        formattedPhone: `${effectiveCode} ${subscriberDigits}`,
        telHref: `${effectiveCode}${subscriberDigits}`,
      };
    }
    return { ok: false, error: 'Please select a valid country code.' };
  }

  if (!rule.pattern.test(subscriberDigits)) {
    return { ok: false, error: rule.hint };
  }

  return {
    ok: true,
    countryCode: rule.code,
    mobileNumber: subscriberDigits,
    formattedPhone: `${rule.code} ${subscriberDigits}`,
    telHref: `${rule.code}${subscriberDigits}`,
  };
}
