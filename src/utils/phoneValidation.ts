const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export const BD_PHONE_ERROR_MESSAGE =
  'Please enter a valid Bangladeshi mobile number (e.g., 017XXXXXXXX or +88017XXXXXXXX).';

export interface PhoneValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Validates and normalizes Bangladeshi mobile numbers on the client.
 * Accepts 01[3-9]XXXXXXXX, +8801[3-9]XXXXXXXX, 8801[3-9]XXXXXXXX, and Bengali numerals.
 * Normalizes consistently to `01XXXXXXXXX`.
 */
export function validateAndNormalizeBdPhone(raw: unknown): PhoneValidationResult {
  if (typeof raw !== 'string') {
    return { valid: false, normalized: '', error: BD_PHONE_ERROR_MESSAGE };
  }

  const ascii = raw.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch).trim();
  if (!ascii) {
    return { valid: false, normalized: '', error: BD_PHONE_ERROR_MESSAGE };
  }

  if (/[^0-9+\s().-]/.test(ascii)) {
    return { valid: false, normalized: '', error: BD_PHONE_ERROR_MESSAGE };
  }

  const compact = ascii.replace(/[\s().-]/g, '');
  if (compact.includes('+') && !compact.startsWith('+')) {
    return { valid: false, normalized: '', error: BD_PHONE_ERROR_MESSAGE };
  }
  if ((compact.match(/\+/g) || []).length > 1) {
    return { valid: false, normalized: '', error: BD_PHONE_ERROR_MESSAGE };
  }

  let local = compact;
  if (local.startsWith('+880')) {
    local = `0${local.slice(4)}`;
  } else if (local.startsWith('00880')) {
    local = `0${local.slice(5)}`;
  } else if (local.startsWith('880')) {
    local = `0${local.slice(3)}`;
  }

  if (!/^01[3-9]\d{8}$/.test(local)) {
    return { valid: false, normalized: '', error: BD_PHONE_ERROR_MESSAGE };
  }

  return { valid: true, normalized: local };
}
