const webpush = require('web-push');
const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { buildPushPayload } = require('../push-payload.cjs');
const { isAdminUser } = require('../dua-admin.cjs');

const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
const ar = value => String(value).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

function requestOrigin(req) {
  if (process.env.APP_ORIGIN) return process.env.APP_ORIGIN;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return host ? proto + '://' + host : '';
}

// ينشر المالك تحديًا في مجموعته، فيصل إشعار لكل عضو مفعّل الإشعارات.
// نفس مسار Web Push المستخدم في تذكيرات الصلاة والورد: نفس الإذن، ونفس معالج sw.js، ونفس مُنشئ الحمولة.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });

    const { groupId, name, kind, unit, target, days } = req.body || {};
    if (!validUuid(groupId)) return send(res, 400, { error: 'معرّف المجموعة غير صالح.' });
    const cleanName = String(name || '').trim();
    const targetCount = Math.round(Number(target));
    const dayCount = Math.round(Number(days));
    if (cleanName.length < 2 || cleanName.length > 60) return send(res, 400, { error: 'اسم التحدي من ٢ إلى ٦٠ حرفًا.' });
    const KIND_UNIT = { tasbeeh: 'تسبيحة', read: 'صفحة', hifz: 'آية' };
    const challengeKind = String(kind || 'tasbeeh');
    if (!KIND_UNIT[challengeKind] && challengeKind !== 'other') return send(res, 400, { error: 'نوع التحدي غير معروف.' });
    const unitLabel = challengeKind === 'other' ? String(unit || '').trim() : KIND_UNIT[challengeKind];
    if (challengeKind === 'other' && (unitLabel.length < 1 || unitLabel.length > 24)) return send(res, 400, { error: 'اكتب وحدة التحدي من ١ إلى ٢٤ حرفًا.' });
    if (!Number.isFinite(targetCount) || targetCount < 1 || targetCount > 1000000) return send(res, 400, { error: 'عدد التسبيحات غير صالح.' });
    if (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 90) return send(res, 400, { error: 'مدة التحدي من يوم إلى ٩٠ يومًا.' });

    const { data: group, error: groupError } = await admin.from('wird_groups').select('id,name,owner_id,is_public').eq('id', groupId).maybeSingle();
    if (groupError) throw groupError;
    if (!group) return send(res, 404, { error: 'المجموعة غير موجودة.' });

    // المجتمع العام (مجتمع وِرد): صاحب التطبيق وحده ينشئ التحديات.
    // هذا الحجب هو الفاصل: إخفاء الزر في التطبيق مجرد راحة.
    if (group.is_public) {
      if (!isAdminUser(user)) {
        return send(res, 403, { error: 'إنشاء التحديات في مجتمع وِرد متاح لصاحب التطبيق فقط. تقدر تنشئ تحديًا في مجتمعك الخاص.' });
      }
    } else {
      const { data: mine, error: mineError } = await admin.from('wird_group_members').select('role').eq('group_id', groupId).eq('user_id', user.id).maybeSingle();
      if (mineError) throw mineError;
      if (!mine || mine.role !== 'owner') return send(res, 403, { error: 'إنشاء التحدي متاح لمالك المجموعة فقط.' });
    }

    const startsOn = new Date().toISOString().slice(0, 10);
    const endsOn = new Date(Date.now() + (dayCount - 1) * 86400000).toISOString().slice(0, 10);
    const { data: challenge, error: challengeError } = await admin.from('wird_challenges')
      .insert({ group_id: groupId, owner_id: user.id, name: cleanName, kind: challengeKind, unit: challengeKind === 'other' ? unitLabel : null, target_count: targetCount, days: dayCount, starts_on: startsOn, ends_on: endsOn })
      .select('id').single();
    if (challengeError) throw challengeError;

    // الأعضاء الآخرون فقط؛ صاحب التحدي لا يصله إشعار عن تحديه.
    const { data: members, error: membersError } = await admin.from('wird_group_members').select('user_id').eq('group_id', groupId).neq('user_id', user.id);
    if (membersError) throw membersError;
    const memberIds = (members || []).map(m => m.user_id);

    let sent = 0, failed = 0;
    if (memberIds.length) {
      const { data: devices, error: devicesError } = await admin.from('wird_devices')
        .select('device_id,subscription').in('user_id', memberIds).not('subscription', 'is', null);
      if (devicesError) throw devicesError;
      if (devices?.length) {
        if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_SUBJECT) {
          return send(res, 503, { error: 'إعداد إشعارات ورد غير مكتمل.' });
        }
        webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
        const payload = buildPushPayload({
          title: 'وِرد',
          body: `تحدي جديد في مجتمع وِرد: ${cleanName}. الهدف ${ar(targetCount)} ${unitLabel}. افتح وِرد وشارك.`,
          tag: `challenge-${challenge.id}`,
          origin: requestOrigin(req),
          url: `/?c=${challenge.id}`
        });
        for (const device of devices) {
          try {
            await webpush.sendNotification(device.subscription, JSON.stringify(payload));
            sent++;
          } catch (error) {
            failed++;
            const status = error?.statusCode;
            if (status === 404 || status === 410) await admin.from('wird_devices').update({ subscription: null }).eq('device_id', device.device_id);
            else console.error('challenge push', device.device_id, error);
          }
        }
      }
    }
    return send(res, 200, { ok: true, challengeId: challenge.id, members: memberIds.length, sent, failed });
  } catch (error) {
    console.error('challenge publish api', error);
    return send(res, 500, { error: 'تعذّر نشر التحدي.' });
  }
};
