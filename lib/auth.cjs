// Phone-first credentials backed by Supabase Email Auth.
// The synthetic email is never shown to the user and cannot receive mail.
function toEnglishDigits(value) {
  return String(value || '').replace(/[٠-٩۰-۹]/g, ch => {
    const arabic = '٠١٢٣٤٥٦٧٨٩';
    const persian = '۰۱۲۳۴۵۶۷۸۹';
    const i = arabic.indexOf(ch);
    return String(i >= 0 ? i : persian.indexOf(ch));
  });
}
function normalizePhone(value) {
  let phone = toEnglishDigits(value).trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^01\d{9}$/.test(phone)) phone = '+20' + phone.slice(1);
  else if (/^20\d{10}$/.test(phone)) phone = '+' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
function phoneLoginEmail(value) {
  const phone = normalizePhone(value);
  if (!phone) return null;
  return `wird-${phone.replace(/\D/g, '')}@phone.wird.invalid`;
}
function getUserPhone(user) {
  if (!user) return null;
  // The alias email is generated from the canonical phone and is not user-editable metadata.
  const match = String(user.email || '').match(/^wird-(\d{8,15})@phone\.wird\.invalid$/i);
  if (match) return normalizePhone('+' + match[1]);
  return normalizePhone(user.phone || user.user_metadata?.phone_e164 || user.user_metadata?.phone || '');
}
module.exports = { toEnglishDigits, normalizePhone, phoneLoginEmail, getUserPhone };
