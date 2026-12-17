const { getAdminClient, getUserFromRequest, send } = require('../lib/supabase.cjs');
const { getUserPhone } = require('../lib/auth.cjs');

module.exports = async (req, res) => {
  if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'يجب تسجيل الدخول إلى حسابك أولًا.' });

    const userPhone = getUserPhone(user);
    if (req.method === 'POST') {
      const body = req.body || {};
      const fullName = String(body.fullName || '').trim().slice(0, 100);
      if (fullName.length < 2) return send(res, 400, { error: 'اكتب اسمًا صحيحًا.' });
      const payload = {
        id: user.id,
        full_name: fullName,
        phone: userPhone,
        updated_at: new Date().toISOString()
      };
      if (Object.prototype.hasOwnProperty.call(body, 'sharePhonePrivate')) payload.share_phone_private = body.sharePhonePrivate === true;
      if (Object.prototype.hasOwnProperty.call(body, 'allowGroupReminders')) payload.allow_group_reminders = body.allowGroupReminders !== false;
      const { data, error } = await admin.from('profiles').upsert(payload, { onConflict: 'id' })
        .select('share_phone_private,allow_group_reminders').single();
      if (error) throw error;
      return send(res, 200, {
        ok: true,
        fullName,
        phone: userPhone,
        sharePhonePrivate: data?.share_phone_private === true,
        allowGroupReminders: data?.allow_group_reminders !== false
      });
    }

    const { data, error } = await admin.from('profiles').select('full_name,share_phone_private,allow_group_reminders').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return send(res, 200, { ok: true, fullName: data?.full_name || user.user_metadata?.full_name || '', phone: userPhone, sharePhonePrivate: data?.share_phone_private === true, allowGroupReminders: data?.allow_group_reminders !== false });
  } catch (error) {
    console.error('profile api', error);
    return send(res, 500, { error: 'تعذّر حفظ بيانات الحساب.' });
  }
};
