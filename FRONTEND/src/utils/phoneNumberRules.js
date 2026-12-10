export const LOCAL_LENGTH_BY_DIAL_CODE = {
  '+93': 9,
  '+61': 9,
  '+43': 10,
  '+880': 10,
  '+32': 9,
  '+55': 11,
  '+1': 10,
  '+86': 11,
  '+20': 10,
  '+33': 9,
  '+49': 11,
  '+852': 8,
  '+91': 10,
  '+62': 11,
  '+353': 9,
  '+972': 9,
  '+39': 10,
  '+81': 11,
  '+254': 9,
  '+965': 8,
  '+60': 10,
  '+52': 10,
  '+31': 9,
  '+64': 9,
  '+234': 10,
  '+47': 8,
  '+968': 8,
  '+92': 10,
  '+63': 10,
  '+48': 9,
  '+351': 9,
  '+974': 8,
  '+7': 10,
  '+966': 9,
  '+65': 8,
  '+27': 9,
  '+82': 10,
  '+34': 9,
  '+94': 9,
  '+46': 9,
  '+41': 9,
  '+66': 9,
  '+90': 10,
  '+971': 9,
  '+44': 10,
  '+84': 9,
};

export const LOCAL_PATTERN_BY_DIAL_CODE = {
  '+91': /^[6-9]\d{9}$/,
};

export const getLocalPhoneLength = (dialCode = '+91') =>
  LOCAL_LENGTH_BY_DIAL_CODE[dialCode] || 10;

export const getLocalPhonePattern = (dialCode = '+91') =>
  LOCAL_PATTERN_BY_DIAL_CODE[dialCode] || new RegExp(`^\\d{${getLocalPhoneLength(dialCode)}}$`);

export const getPhoneValidationMessage = (dialCode = '+91') => {
  const expectedLength = getLocalPhoneLength(dialCode);
  if (dialCode === '+91') {
    return `Phone number for ${dialCode} must be exactly ${expectedLength} digits and start with 6, 7, 8, or 9.`;
  }
  return `Phone number for ${dialCode} must be exactly ${expectedLength} digits.`;
};

export const limitPhoneDigits = (value, dialCode = '+91') =>
  String(value || '').replace(/\D/g, '').slice(0, getLocalPhoneLength(dialCode));

export const isValidLocalPhoneNumber = (value, dialCode = '+91') => {
  return getLocalPhonePattern(dialCode).test(String(value || '').trim());
};
