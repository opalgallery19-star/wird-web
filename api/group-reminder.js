const webpush = require('web-push');
const { getAdminClient, getUserFromRequest, send } = require('../lib/supabase.cjs');
const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });
    const { groupId, recipientId } = req.body || {};
    if (!validUuid(groupId) || !validUuid(recipientId) || recipientId === user.id) return send(res, 400, { error: 'بيانات التذكير غير صالحة.' });
    const { data: group, error: groupError } = await admin.from('wird_groups').select('id,name,is_public').eq('id', groupId).maybeSingle();
    if (groupError) throw groupError;
    if (!group || group.is_public) return send(res, 403, { error: 'التذكير متاح داخل المجموعات الخاصة فقط.' });
    const { data: memberships, error: mErr } = await admin.from('wird_group_members').select('user_id').eq('group_id', groupId).in('user_id', [user.id, recipientId]);
    if (mErr) throw mErr;
    if ((memberships || []).length !== 2) return send(res, 403, { error: 'يجب أن تكونا عضوين في المجموعة نفسها.' });
    const [{ data: sender }, { data: recipient, error: pErr }] = await Promise.all([
      admin.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
      admin.from('profiles').select('full_name,allow_group_reminders').eq('id', recipientId).maybeSingle()
    ]);
    if (pErr) throw pErr;
    if (!recipient || recipient.allow_group_reminders === false) return send(res, 403, { error: 'هذا العضو لا يستقبل تذكيرات المجموعات.' });
    const { data: devices, error: dErr } = await admin.from('wird_devices').select('device_id,subscription').eq('user_id', recipientId).not('subscription', 'is', null);
    if (dErr) throw dErr;
    if (!devices?.length) return send(res, 409, { error: 'هذا العضو لم يفعّل إشعارات وِرد على أي جهاز.' });
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_SUBJECT) return send(res, 503, { error: 'إعداد إشعارات وِرد غير مكتمل.' });
    webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const sentOn = new Date().toISOString().slice(0, 10);
    const { error: insertError } = await admin.from('wird_group_reminders').insert({ group_id: groupId, sender_id: user.id, recipient_id: recipientId, sent_on: sentOn });
    if (insertError?.code === '23505') return send(res, 429, { error: 'أرسلت تذكيرًا لهذا العضو اليوم بالفعل.' });
    if (insertError) throw insertError;
    const title = `تذكير من مجموعة ${group.name}`;
    const body = `${sender?.full_name || 'أحد أعضاء المجموعة'} بيفكّرك بوردك اليومي.`;
    let delivered = 0;
    for (const device of devices) {
      try { await webpush.sendNotification(device.subscription, JSON.stringify({ title, body, tag: `group-reminder-${groupId}-${user.id}-${sentOn}`, url: '/?groups=1' })); delivered++; }
      catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) await admin.from('wird_devices').update({ subscription: null }).eq('device_id', device.device_id);
        else console.error('group reminder push', err);
      }
    }
    if (!delivered) {
      await admin.from('wird_group_reminders').delete().eq('group_id', groupId).eq('sender_id', user.id).eq('recipient_id', recipientId).eq('sent_on', sentOn);
      return send(res, 502, { error: 'تعذّر تسليم التذكير إلى أجهزة هذا العضو.' });
    }
    return send(res, 200, { ok: true, delivered });
  } catch (error) {
    console.error('group reminder api', error);
    return send(res, 500, { error: 'تعذّر إرسال التذكير.' });
  }
};
