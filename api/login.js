const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { getAdminClient, send } = require('../lib/supabase.cjs');
const { normalizePhone, phoneLoginEmail } = require('../lib/auth.cjs');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const phone = normalizePhone(req.body?.phone);
    const password = String(req.body?.password || '');
    if (!phone || !password) return send(res, 400, { error: 'أدخل رقم الهاتف وكلمة المرور.' });

    const admin = getAdminClient();
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const keyHash = hash(`login:${phone}:${ip}`);
    const { data: allowed, error: checkError } = await admin.rpc('wird_auth_attempt_allowed', { p_key_hash: keyHash });
    if (checkError) throw checkError;
    if (allowed === false) return send(res, 429, { error: 'تم إيقاف محاولات الدخول مؤقتًا بسبب تكرار كلمة المرور الخاطئة. حاول بعد ١٥ دقيقة.' });

    const url = process.env.SUPABASE_URL;
    const anonKey = process.env.SUPABASE_ANON_KEY;
    if (!url || !anonKey) return send(res, 500, { error: 'إعداد تسجيل الدخول غير مكتمل على الخادم.' });
    const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

    let { data, error } = await client.auth.signInWithPassword({ email: phoneLoginEmail(phone), password });

    // One-time compatibility path for accounts created by the older Phone Auth version.
    // The user's existing password is preserved; the auth email is changed to the private alias.
    if (error) {
      const { data: legacyProfile, error: profileError } = await admin.from('profiles').select('id').eq('phone', phone).maybeSingle();
      if (profileError) throw profileError;
      if (legacyProfile?.id) {
        const { error: migrateError } = await admin.auth.admin.updateUserById(legacyProfile.id, {
          email: phoneLoginEmail(phone), email_confirm: true
        });
        if (!migrateError) ({ data, error } = await client.auth.signInWithPassword({ email: phoneLoginEmail(phone), password }));
      }
    }

    if (error || !data?.session) {
      const { data: count, error: bumpError } = await admin.rpc('wird_auth_attempt_failed', { p_key_hash: keyHash });
      if (bumpError) throw bumpError;
      const attempts = Number(count || 0);
      const remaining = Math.max(0, 5 - attempts);
      return send(res, attempts >= 5 ? 429 : 401, {
        error: attempts >= 5 ? 'تم إيقاف محاولات الدخول مؤقتًا لمدة ١٥ دقيقة.' : 'رقم الهاتف أو كلمة المرور غير صحيحين.',
        remainingAttempts: remaining
      });
    }
    const { error: clearError } = await admin.rpc('wird_auth_attempt_clear', { p_key_hash: keyHash });
    if (clearError) throw clearError;
    return send(res, 200, { ok: true, session: data.session, user: data.user });
  } catch (error) {
    console.error('login api', error);
    return send(res, 500, { error: 'تعذّر تسجيل الدخول الآن. حاول مرة أخرى.' });
  }
};
