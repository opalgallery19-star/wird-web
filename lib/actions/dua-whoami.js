// فحص خفيف: هل الحساب المسجَّل الآن هو حساب المالك؟
// لا يعيد أي بيانات، ولا يفرّق بين «غير مسجّل» و«مسجّل برقم آخر»: كل الحالات admin:false.
// الحجب الحقيقي يبقى في dua-owner.js (403) — هذا مجرد جواب لبناء الصف في «المزيد».
const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { getUserPhone } = require('../auth.cjs');
const { adminPhone } = require('../dua-admin.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const owner = adminPhone();
  if (!owner) return send(res, 200, { ok: true, admin: false });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 200, { ok: true, admin: false });
    const phone = getUserPhone(user);
    return send(res, 200, { ok: true, admin: !!phone && phone === owner });
  } catch (error) {
    console.error('dua whoami api', error);
    return send(res, 200, { ok: true, admin: false });
  }
};
