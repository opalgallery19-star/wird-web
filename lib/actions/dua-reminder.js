// حفظ إعداد تذكير الدعاء من صفحة المالك فقط.
// نفس بوابة dua-owner: رقم المالك من WIRD_ADMIN_PHONE، والجلسة هي المصدر.
const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { getUserPhone } = require('../auth.cjs');
const { adminPhone } = require('../dua-admin.cjs');
const { normalizeTime, saveDuaReminder } = require('../reminders.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const owner = adminPhone();
  if (!owner) return send(res, 503, { error: 'لم يُضبط حساب المالك بعد.' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });
    const phone = getUserPhone(user);
    if (!phone || phone !== owner) return send(res, 403, { error: 'غير متاح.' });

    const body = req.body || {};
    const time = normalizeTime(body.time);
    if (!time) return send(res, 400, { error: 'الوقت غير صحيح.' });
    const enabled = body.enabled === false ? false : true;
    const saved = await saveDuaReminder(admin, { enabled, time });
    return send(res, 200, { ok: true, reminder: saved });
  } catch (error) {
    console.error('dua reminder save', error);
    return send(res, 500, { error: 'تعذّر حفظ الإعداد الآن.' });
  }
};
