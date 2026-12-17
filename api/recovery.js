const crypto = require('node:crypto');
const { getAdminClient, getUserFromRequest, send } = require('../lib/supabase.cjs');

function normalizePhone(value) {
  let phone = String(value || '').trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^01\d{9}$/.test(phone)) phone = '+20' + phone.slice(1);
  else if (/^20\d{10}$/.test(phone)) phone = '+' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
function newRecoveryCode() {
  const raw = crypto.randomBytes(16).toString('hex').toUpperCase();
  return raw.match(/.{1,4}/g).join('-');
}
function normalizeCode(value) { return String(value || '').toUpperCase().replace(/[^A-F0-9]/g, ''); }
function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
}
async function issueCode(admin, userId, rotate) {
  const { count, error: lookupError } = await admin.from('wird_password_recovery_codes')
    .select('*', { count: 'exact', head: true }).eq('user_id', userId);
  if (lookupError) throw lookupError;
  if (count && !rotate) return { status: 409, body: { error: 'لديك كود استرداد بالفعل. إذا فقدته وأنت مسجل الدخول، يمكنك إنشاء كود جديد وإلغاء القديم.' } };
  const code = newRecoveryCode();
  const { error } = await admin.from('wird_password_recovery_codes').upsert({
    user_id: userId,
    code_hash: sha(normalizeCode(code)),
    created_at: new Date().toISOString(),
    used_at: null
  }, { onConflict: 'user_id' });
  if (error) throw error;
  return { status: 200, body: { ok: true, recoveryCode: code } };
}

module.exports = async (req, res) => {
  if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    if (req.method === 'GET') {
      const user = await getUserFromRequest(req, admin);
      if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });
      const { count, error } = await admin.from('wird_password_recovery_codes')
        .select('*', { count: 'exact', head: true }).eq('user_id', user.id);
      if (error) throw error;
      return send(res, 200, { ok: true, hasRecoveryCode: (count || 0) > 0 });
    }

    const action = String(req.body?.action || '');
    if (action === 'issue') {
      const user = await getUserFromRequest(req, admin);
      if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا لإنشاء كود الاسترداد.' });
      const result = await issueCode(admin, user.id, req.body?.rotate === true);
      return send(res, result.status, result.body);
    }

    if (action === 'reset') {
      const phone = normalizePhone(req.body?.phone);
      const enteredCode = normalizeCode(req.body?.recoveryCode);
      const newPassword = String(req.body?.newPassword || '');
      if (!phone || enteredCode.length !== 32 || newPassword.length < 10 || newPassword.length > 64) {
        return send(res, 400, { error: 'رقم الهاتف أو كود الاسترداد غير صحيح، أو كلمة المرور الجديدة لا تحقق الشروط.' });
      }
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const keyHash = sha(`recovery:${phone}:${ip}`);
      const { data: allowed, error: limitError } = await admin.rpc('wird_auth_attempt_allowed', { p_key_hash: keyHash });
      if (limitError) throw limitError;
      if (allowed === false) return send(res, 429, { error: 'تم إيقاف محاولات الاسترداد مؤقتًا لمدة ١٥ دقيقة.' });

      // Use one generic error for unknown phone and wrong backup code to avoid account enumeration.
      const { data: profile, error: profileError } = await admin.from('profiles')
        .select('id').eq('phone', phone).maybeSingle();
      if (profileError) throw profileError;
      let valid = false;
      let userId = null;
      if (profile?.id) {
        const { data: saved, error: codeError } = await admin.from('wird_password_recovery_codes')
          .select('code_hash').eq('user_id', profile.id).maybeSingle();
        if (codeError) throw codeError;
        if (saved?.code_hash && safeEqual(saved.code_hash, sha(enteredCode))) { valid = true; userId = profile.id; }
      }
      if (!valid) {
        const { data: attempts, error: bumpError } = await admin.rpc('wird_auth_attempt_failed', { p_key_hash: keyHash });
        if (bumpError) throw bumpError;
        const number = Number(attempts || 0);
        return send(res, number >= 5 ? 429 : 400, { error: number >= 5 ? 'تم إيقاف محاولات الاسترداد مؤقتًا لمدة ١٥ دقيقة.' : 'رقم الهاتف أو كود الاسترداد غير صحيح.' });
      }

      const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password: newPassword });
      if (updateError) throw updateError;
      // A backup code is single-use: replace its hash and return a fresh code once.
      const replacement = newRecoveryCode();
      const { error: saveError } = await admin.from('wird_password_recovery_codes').upsert({
        user_id: userId, code_hash: sha(normalizeCode(replacement)), created_at: new Date().toISOString(), used_at: null
      }, { onConflict: 'user_id' });
      if (saveError) throw saveError;
      await admin.rpc('wird_auth_attempt_clear', { p_key_hash: keyHash });
      return send(res, 200, { ok: true, recoveryCode: replacement, message: 'تم تغيير كلمة المرور. احتفظ بكود الاسترداد الجديد؛ الكود السابق لم يعد صالحًا.' });
    }

    if (action === 'support') {
      const fullName = String(req.body?.fullName || '').trim().slice(0, 100);
      const phone = normalizePhone(req.body?.phone);
      const reason = String(req.body?.reason || '').trim().slice(0, 500);
      if (fullName.length < 2 || !phone) return send(res, 400, { error: 'اكتب الاسم ورقم الهاتف بصورة صحيحة.' });
      const phoneHash = sha(phone);
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const ipHash = sha(ip);
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [{ count: phoneCount, error: phoneCountError }, { count: ipCount, error: ipCountError }] = await Promise.all([
        admin.from('wird_password_recovery_requests').select('*', { count: 'exact', head: true }).eq('phone_hash', phoneHash).gte('created_at', since),
        admin.from('wird_password_recovery_requests').select('*', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', since)
      ]);
      if (phoneCountError) throw phoneCountError;
      if (ipCountError) throw ipCountError;
      if ((phoneCount || 0) >= 2 || (ipCount || 0) >= 5) return send(res, 429, { error: 'تم إرسال عدد كافٍ من طلبات المساعدة خلال آخر ٢٤ ساعة.' });
      const { error } = await admin.from('wird_password_recovery_requests').insert({
        full_name: fullName, phone, phone_hash: phoneHash, ip_hash: ipHash, reason: reason || 'فقدت كلمة المرور وكود الاسترداد.', status: 'pending'
      });
      if (error) throw error;
      return send(res, 200, { ok: true, message: 'تم إرسال طلبك إلى إدارة وِرد. لا ترسل كلمة مرورك لأي شخص.' });
    }

    return send(res, 400, { error: 'طلب غير معروف.' });
  } catch (error) {
    console.error('recovery api', error);
    return send(res, 500, { error: 'تعذّرت معالجة طلب الاسترداد الآن.' });
  }
};
