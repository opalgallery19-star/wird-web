const crypto = require('node:crypto');
const { getAdminClient, send } = require('../lib/supabase.cjs');

function normalizePhone(value) {
  let phone = String(value || '').trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^01\d{9}$/.test(phone)) phone = '+20' + phone.slice(1);
  else if (/^20\d{10}$/.test(phone)) phone = '+' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const safeEqual = (a, b) => {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const expected = process.env.WIRD_ADMIN_KEY || '';
    const supplied = String(req.headers['x-admin-key'] || '');
    if (!expected || !safeEqual(expected, supplied)) return send(res, 401, { error: 'غير مصرح.' });

    const requestId = Number(req.body?.requestId);
    const phone = normalizePhone(req.body?.phone);
    if (!Number.isInteger(requestId) || requestId <= 0 || !phone) return send(res, 400, { error: 'رقم الطلب أو الهاتف غير صالح.' });

    const admin = getAdminClient();
    const phoneHash = sha(phone);
    const { data: request, error: requestError } = await admin.from('wird_password_recovery_requests')
      .select('id,phone_hash,status').eq('id', requestId).maybeSingle();
    if (requestError) throw requestError;
    if (!request || request.phone_hash !== phoneHash || !['pending', 'reviewing'].includes(request.status)) {
      return send(res, 404, { error: 'طلب المساعدة غير موجود أو لا يطابق رقم الهاتف أو تمت معالجته.' });
    }

    const { data: profile, error: profileError } = await admin.from('profiles').select('id').eq('phone', phone).maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.id) return send(res, 404, { error: 'لا يوجد حساب مطابق لهذا الرقم.' });

    const code = crypto.randomBytes(16).toString('hex').toUpperCase().match(/.{1,4}/g).join('-');
    const normalized = code.replace(/-/g, '');
    const { error: saveError } = await admin.from('wird_password_recovery_codes').upsert({
      user_id: profile.id,
      code_hash: sha(normalized),
      created_at: new Date().toISOString(),
      used_at: null
    }, { onConflict: 'user_id' });
    if (saveError) throw saveError;

    const { error: updateError } = await admin.from('wird_password_recovery_requests')
      .update({ status: 'resolved', reviewed_at: new Date().toISOString(), admin_note: 'تم إصدار كود استرداد جديد بعد مراجعة الإدارة.' })
      .eq('id', requestId);
    if (updateError) throw updateError;
    return send(res, 200, { ok: true, recoveryCode: code, message: 'تم إصدار كود جديد. أرسله لصاحب الحساب عبر وسيلة تواصل مستقلة بعد التحقق من هويته.' });
  } catch (error) {
    console.error('admin recovery api', error);
    return send(res, 500, { error: 'تعذّرت معالجة طلب الإدارة.' });
  }
};
