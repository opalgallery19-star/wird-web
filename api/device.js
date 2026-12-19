const crypto = require('node:crypto');
const { getAdminClient, getUserFromRequest, send } = require('../lib/supabase.cjs');
const { DUA_REMINDER_TIME } = require('../lib/reminders.cjs');

const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const uuidOk = value => /^[0-9a-f-]{36}$/i.test(String(value || ''));

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const body = req.body || {};
    const deviceId = String(body.deviceId || '');
    const deviceToken = String(body.deviceToken || '');
    if (!uuidOk(deviceId) || deviceToken.length < 32 || deviceToken.length > 256) {
      return send(res, 400, { error: 'معرّف الجهاز غير صالح.' });
    }

    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (req.headers.authorization && !user) return send(res, 401, { error: 'انتهت جلسة الدخول.' });
    const { data: existing, error: readError } = await admin.from('wird_devices')
      .select('device_id,device_token_hash').eq('device_id', deviceId).maybeSingle();
    if (readError) throw readError;
    const tokenHash = hash(deviceToken);
    if (existing?.device_token_hash && existing.device_token_hash !== tokenHash) return send(res, 403, { error: 'تعذّر التحقق من الجهاز.' });

    const coords = body.coordinates || null;
    const latitude = coords && Number.isFinite(+coords.lat) && Math.abs(+coords.lat) <= 90 ? +coords.lat : null;
    const longitude = coords && Number.isFinite(+coords.lon) && Math.abs(+coords.lon) <= 180 ? +coords.lon : null;
    let subscription = body.subscription && typeof body.subscription.endpoint === 'string' ? body.subscription : null;
    if (subscription) {
      let endpoint; try { endpoint = new URL(subscription.endpoint); } catch { return send(res, 400, { error: 'عنوان اشتراك الإشعارات غير صالح.' }); }
      if (endpoint.protocol !== 'https:' || !subscription.keys?.p256dh || !subscription.keys?.auth) return send(res, 400, { error: 'بيانات اشتراك الإشعارات غير مكتملة.' });
    }
    const payload = {
      device_id: deviceId,
      user_id: user?.id || null,
      device_token_hash: tokenHash,
      subscription,
      latitude,
      longitude,
      city: String(body.city || '').slice(0, 100) || null,
      country: String(body.country || 'Egypt').slice(0, 100),
      timezone: String(body.timezone || 'Africa/Cairo').slice(0, 80),
      method: Number.isInteger(+body.method) ? +body.method : 5,
      school: Number.isInteger(+body.school) ? +body.school : 0,
      reminder_time: /^([01]\d|2[0-3]):[0-5]\d$/.test(body.reminderTime) ? body.reminderTime : '20:00',
      reminder_enabled: body.reminderEnabled !== false,
      morning_adhkar_enabled: body.morningAdhkarEnabled !== false,
      morning_adhkar_time: /^([01]\d|2[0-3]):[0-5]\d$/.test(body.morningAdhkarTime) ? body.morningAdhkarTime : '07:00',
      evening_adhkar_enabled: body.eveningAdhkarEnabled !== false,
      evening_adhkar_time: /^([01]\d|2[0-3]):[0-5]\d$/.test(body.eveningAdhkarTime) ? body.eveningAdhkarTime : '17:00',
      challenge_reminder_enabled: body.challengeReminderEnabled !== false,
      challenge_reminder_time: /^([01]\d|2[0-3]):[0-5]\d$/.test(body.challengeReminderTime) ? body.challengeReminderTime : '19:00',
      // تذكير الدعاء إجباري: يُكتب ثابتًا مهما أرسل الجهاز.
      dua_reminder_enabled: true,
      dua_reminder_time: DUA_REMINDER_TIME,
      goal: Math.max(1, Math.min(100, Number(body.goal) || 2)),
      completed_on: /^\d{4}-\d{2}-\d{2}$/.test(body.completedOn || '') ? body.completedOn : null,
      updated_at: new Date().toISOString()
    };
    const { error } = await admin.from('wird_devices').upsert(payload, { onConflict: 'device_id' });
    if (error) throw error;
    return send(res, 200, { ok: true });
  } catch (error) {
    console.error('device api', error);
    return send(res, 500, { error: 'تعذّر حفظ إعدادات الجهاز.' });
  }
};
