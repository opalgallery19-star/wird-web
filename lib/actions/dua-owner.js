// شاشة المالك: من دعا له ومتى. محجوبة على الخادم بجلسة صاحب رقم المالك نفسه.
const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { getUserPhone } = require('../auth.cjs');
const { adminPhone } = require('../dua-admin.cjs');
const { loadDuaReminder } = require('../reminders.cjs');

const TZ = 'Africa/Cairo';
// الرقم كامل لصاحب التطبيق، بصيغة يقرأها الإنسان: +20 102 748 2706
const fullPhone = value => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/[^\d+]/g, '');
  const eg = /^\+?20(1\d{9})$/.exec(digits);
  if (eg) return '+20 ' + eg[1].slice(0, 3) + ' ' + eg[1].slice(3, 6) + ' ' + eg[1].slice(6);
  return digits;
};
function offsetMinutes(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(date).reduce((acc, p) => (acc[p.type] = p.value, acc), {});
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return (asUTC - date.getTime()) / 60000;
}
function startOfTodayUtc(now) {
  const offset = offsetMinutes(now, TZ);
  const local = new Date(now.getTime() + offset * 60000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset * 60000);
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const owner = adminPhone();
  // بلا رقم مالك مضبوط لا تُفتح الشاشة لأحد (إغلاق لا فتح).
  if (!owner) return send(res, 503, { error: 'لم يُضبط حساب المالك بعد.' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });
    const phone = getUserPhone(user);
    if (!phone || phone !== owner) return send(res, 403, { error: 'غير متاح.' });

    const total = await admin.from('dua_events').select('*', { count: 'exact', head: true });
    if (total.error) throw total.error;
    const today = await admin.from('dua_events').select('*', { count: 'exact', head: true })
      .gte('created_at', startOfTodayUtc(new Date()).toISOString());
    if (today.error) throw today.error;
    const anonymous = await admin.from('dua_events').select('*', { count: 'exact', head: true })
      .eq('actor_type', 'anonymous');
    if (anonymous.error) throw anonymous.error;

    const { data: rows, error } = await admin.from('dua_events')
      .select('actor_type,actor_name,actor_user_id,created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;

    const ids = [...new Set((rows || []).map(r => r.actor_user_id).filter(Boolean))];
    let names = {};
    if (ids.length) {
      const { data: profiles, error: profilesError } = await admin.from('profiles')
        .select('id,full_name,phone').in('id', ids);
      if (profilesError) throw profilesError;
      names = (profiles || []).reduce((acc, p) => (acc[p.id] = p, acc), {});
    }

    const items = (rows || []).map(row => {
      const profile = row.actor_user_id ? names[row.actor_user_id] : null;
      const anonymousRow = row.actor_type === 'anonymous';
      return {
        name: anonymousRow ? 'زائر' : (profile?.full_name || row.actor_name || 'مستخدم بلا ملف'),
        phone: anonymousRow ? '' : fullPhone(profile?.phone),
        at: row.created_at,
        anonymous: anonymousRow,
        missingProfile: !anonymousRow && !profile
      };
    });

    const reminder = await loadDuaReminder(admin);
    return send(res, 200, {
      ok: true,
      reminder,
      total: total.count || 0,
      today: today.count || 0,
      anonymous: anonymous.count || 0,
      items
    });
  } catch (error) {
    console.error('dua owner api', error);
    return send(res, 500, { error: 'تعذّر تحميل القائمة الآن.' });
  }
};
