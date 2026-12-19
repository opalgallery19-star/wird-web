const crypto = require('node:crypto');
const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { getUserPhone } = require('../auth.cjs');
const { notifyAdminOfDua } = require('../dua-admin.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (req.headers.authorization && !user) return send(res, 401, { error: 'انتهت جلسة الدخول. سجّل الدخول مرة أخرى.' });
    const anonymousId = String(req.body?.anonymousId || '');
    let row;

    if (user) {
      const { data: profile, error: profileError } = await admin.from('profiles')
        .select('full_name').eq('id', user.id).maybeSingle();
      if (profileError) throw profileError;
      const name = String(profile?.full_name || user.user_metadata?.full_name || '').trim();
      if (!name) return send(res, 400, { error: 'أكمل اسمك من صفحة الملف الشخصي أولًا.' });
      const phone = getUserPhone(user);
      if (!phone) return send(res, 400, { error: 'أكمل رقم الهاتف في حسابك أولًا.' });
      row = {
        actor_type: 'registered',
        actor_user_id: user.id,
        actor_name: name,
        actor_phone: phone,
        anonymous_id: null
      };
    } else {
      if (!/^[a-f0-9-]{20,80}$/i.test(anonymousId)) return send(res, 400, { error: 'معرّف الزائر غير صالح.' });
      row = {
        actor_type: 'anonymous',
        actor_user_id: null,
        actor_name: 'غير مسجل',
        actor_phone: null,
        anonymous_id: crypto.createHash('sha256').update(anonymousId).digest('hex')
      };
    }

    const { error } = await admin.from('dua_events').insert(row);
    if (error && error.code !== '23505') throw error;

    // إشعار المالك بكل دعوة جديدة فقط (لا تكرار عند الضغط مرة أخرى: 23505 لا يُشعر).
    // لا يغيّر نتيجة الحفظ، ولا يؤخّر الرد أكثر من ٢.٥ ثانية، وفشله لا يُفقد الدعوة.
    if (!error) {
      let timer;
      try {
        await Promise.race([
          notifyAdminOfDua({
            admin,
            req,
            actorUserId: row.actor_user_id,
            actorName: row.actor_type === 'anonymous' ? 'زائر' : row.actor_name,
            tag: 'dua-' + Date.now()
          }),
          new Promise(resolve => { timer = setTimeout(() => resolve({ skipped: 'timeout' }), 2500); })
        ]);
      } catch (notifyError) {
        console.error('dua notify', notifyError);
      } finally {
        clearTimeout(timer);
      }
    }

    return send(res, 200, { ok: true });
  } catch (error) {
    console.error('dua api', error);
    return send(res, 500, { error: 'تعذّر تسجيل الدعوة الآن. حاول مرة أخرى.' });
  }
};
