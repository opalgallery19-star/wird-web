const { createClient } = require('@supabase/supabase-js');
const { getAdminClient, send } = require('../lib/supabase.cjs');
const { normalizePhone, phoneLoginEmail } = require('../lib/auth.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  let createdUserId = null;
  try {
    const fullName = String(req.body?.fullName || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    const phone = normalizePhone(req.body?.phone);
    const password = String(req.body?.password || '');
    if (fullName.length < 2) return send(res, 400, { error: 'اكتب اسمك (حرفان على الأقل).' });
    if (!phone) return send(res, 400, { error: 'رقم الهاتف غير صحيح. اكتب الرقم المصري مثل 01012345678.' });
    if (password.length < 10 || password.length > 64) return send(res, 400, { error: 'كلمة المرور يجب أن تكون من ١٠ إلى ٦٤ حرفًا.' });

    const url = process.env.SUPABASE_URL;
    const anonKey = process.env.SUPABASE_ANON_KEY;
    if (!url || !anonKey) return send(res, 503, { error: 'إعداد الحسابات غير مكتمل على Vercel.' });
    const admin = getAdminClient();
    const email = phoneLoginEmail(phone);

    // Existing profile check gives a clean duplicate-number message (legacy and current accounts).
    const { data: existing, error: existingError } = await admin.from('profiles').select('id').eq('phone', phone).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return send(res, 409, { error: 'رقم الهاتف مستخدم بالفعل. سجّل الدخول بدل إنشاء حساب جديد.' });

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone_e164: phone, auth_mode: 'phone_password_alias' }
    });
    if (createError) {
      if (/already|registered|exists|duplicate/i.test(createError.message || '')) {
        return send(res, 409, { error: 'رقم الهاتف مستخدم بالفعل. سجّل الدخول بدل إنشاء حساب جديد.' });
      }
      throw createError;
    }
    createdUserId = created.user.id;

    const { error: profileError } = await admin.from('profiles').upsert({
      id: createdUserId,
      full_name: fullName,
      phone,
      updated_at: new Date().toISOString()
    }, { onConflict: 'id' });
    if (profileError) throw profileError;

    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { data: signedIn, error: signInError } = await client.auth.signInWithPassword({ email, password });
    if (signInError || !signedIn?.session) throw signInError || new Error('Account created, but session was not returned');

    return send(res, 201, { ok: true, session: signedIn.session, user: signedIn.user });
  } catch (error) {
    if (createdUserId) {
      try { await getAdminClient().auth.admin.deleteUser(createdUserId); } catch (cleanupError) { console.error('signup cleanup', cleanupError); }
    }
    if (error?.code === '23505') return send(res, 409, { error: 'رقم الهاتف مستخدم بالفعل. سجّل الدخول بدل إنشاء حساب جديد.' });
    console.error('signup api', error);
    return send(res, 500, { error: 'تعذّر إنشاء الحساب الآن. تأكد من Email Provider ومفاتيح Supabase في Vercel، ثم حاول مرة أخرى.' });
  }
};
