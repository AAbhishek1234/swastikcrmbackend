/**
 * One format for every phone number in the CRM.
 * Indian numbers become 10 digits: "+91 98765-43210", "919876543210", "09876543210", "p:+919876543210" -> "9876543210".
 * Foreign numbers keep their "+<country code>" so they are never cut: "+971501234567" stays as it is.
 */
export const normalisePhone = (raw) => {
  const s = String(raw ?? '').trim().replace(/^p:/i, '');
  if (!s) return '';
  const hasPlus = s.startsWith('+');
  let d = s.replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00') && d.length > 11) return normalisePhone(`+${d.slice(2)}`); // 0091… / 00971… international prefix
  if (hasPlus) return d.startsWith('91') && d.length === 12 ? d.slice(2) : `+${d}`;
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
};

/** Digits with country code, as Meta / WhatsApp expect: "9876543210" -> "919876543210". */
export const withCountryCode = (phone) => {
  const p = normalisePhone(phone);
  if (p.startsWith('+')) return p.slice(1);
  return p.length === 10 ? `${process.env.DEFAULT_COUNTRY_CODE || '91'}${p}` : p;
};
