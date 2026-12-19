const webpush = require('web-push');
const { getAdminClient, send } = require('../lib/supabase.cjs');
const { buildPushPayload, adviceFor } = require('../lib/push-payload.cjs');
const { loadDuaReminder, TZ: DUA_TZ } = require('../lib/reminders.cjs');

const PRAYERS = [
  ['Fajr', 'الفجر'], ['Dhuhr', 'الظهر'], ['Asr', 'العصر'], ['Maghrib', 'المغرب'], ['Isha', 'العشاء']
];
function localParts(date, timezone) {
  const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = type => dateParts.find(p => p.type === type)?.value;
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time };
}
function aladhanDate(date) {
  const [y, m, d] = date.split('-');
  return `${d}-${m}-${y}`;
}
async function getTimings(device, date) {
  const method = Number(device.method || 5), school = Number(device.school || 0);
  let url;
  if (device.latitude != null && device.longitude != null) {
    url = `https://api.aladhan.com/v1/timings/${aladhanDate(date)}?latitude=${device.latitude}&longitude=${device.longitude}&method=${method}&school=${school}`;
  } else if (device.city) {
    url = `https://api.aladhan.com/v1/timingsByCity/${aladhanDate(date)}?city=${encodeURIComponent(device.city)}&country=${encodeURIComponent(device.country || 'Egypt')}&method=${method}&school=${school}`;
  } else return null;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`AlAdhan ${response.status}`);
  const json = await response.json();
  if (!json?.data?.timings) throw new Error('Prayer timings missing');
  return Object.fromEntries(PRAYERS.map(([key]) => [key, String(json.data.timings[key]).split(' ')[0].slice(0, 5)]));
}
function requestOrigin(req) {
  if (process.env.APP_ORIGIN) return process.env.APP_ORIGIN;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return host ? proto + '://' + host : '';
}
async function notify(subscription, title, body, tag, origin, url) {
  const payload = buildPushPayload({ title, body, tag, origin, url });
  return webpush.sendNotification(subscription, JSON.stringify(payload));
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const arabicNumber = value => String(value).replace(/\d/g, d => AR_DIGITS[+d]);
// صيغة العدد مع الوحدة: «صفحة واحدة»، «صفحتين»، «٧ صفحات»، «١١٥٣ تسبيحة».
function remainingPhrase(count, kind, unit) {
  const custom = String(unit || '').trim();
  const forms = kind === 'read' ? ['صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة']
    : kind === 'hifz' ? ['آية واحدة', 'آيتين', 'آيات', 'آية']
      : ['تسبيحة واحدة', 'تسبيحتين', 'تسبيحات', 'تسبيحة'];
  if (custom) return `${arabicNumber(count)} ${custom}`;
  if (count === 1) return forms[0];
  if (count === 2) return forms[1];
  if (count >= 3 && count <= 10) return `${arabicNumber(count)} ${forms[2]}`;
  return `${arabicNumber(count)} ${forms[3]}`;
}
// أقرب تحدي شغّال للمستخدم ولسه مخلصهوش: العام أو مجموعة هو عضو فيها.
async function pickChallenge(admin, userId, date) {
  try {
    const { data: publicGroup } = await admin.from('wird_groups').select('id').eq('is_public', true).maybeSingle();
    const { data: memberships } = await admin.from('wird_group_members').select('group_id').eq('user_id', userId);
    const ids = new Set();
    if (publicGroup?.id) ids.add(publicGroup.id);
    (memberships || []).forEach(row => { if (row?.group_id) ids.add(row.group_id); });
    if (!ids.size) return null;
    const { data: challenges } = await admin.from('wird_challenges')
      .select('id,name,kind,unit,target_count,ends_on')
      .in('group_id', [...ids]).is('deleted_at', null).lte('starts_on', date).gte('ends_on', date)
      .order('ends_on', { ascending: true }).limit(6);
    for (const challenge of challenges || []) {
      const { data: progress } = await admin.rpc('get_wird_challenge', { p_challenge_id: challenge.id, p_user_id: userId });
      const target = Number(progress?.target || challenge.target_count || 0);
      const done = Number(progress?.done || 0);
      if (target > 0 && done < target) {
        return { ...challenge, target, done, remaining: Math.max(0, target - done) };
      }
    }
  } catch (error) {
    console.error('cron challenge pick', error);
  }
  return null;
}

module.exports = async (req, res) => {
  const expected = process.env.CRON_SECRET;
  if (!expected || req.headers.authorization !== `Bearer ${expected}`) return send(res, 401, { error: 'Unauthorized' });
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_SUBJECT) {
    return send(res, 503, { error: 'VAPID environment variables are missing' });
  }
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const admin = getAdminClient();
    const { data: devices, error } = await admin.from('wird_devices').select('*').not('subscription', 'is', null).limit(1000);
    if (error) throw error;
    const now = new Date();
    // إعداد تذكير الدعاء من صاحب التطبيق؛ لو الصف مش موجود أو حصل خطأ يرجع للافتراضي ٩:٣٠ م.
    const dua = await loadDuaReminder(admin);
    const duaLocal = localParts(now, DUA_TZ);
    let sent = 0, failed = 0;

    for (const device of devices || []) {
      try {
        const tz = device.timezone || 'Africa/Cairo';
        const local = localParts(now, tz);
        let timings = device.cached_prayer_times;
        if (device.cached_prayer_date !== local.date || !timings) {
          timings = await getTimings(device, local.date);
          if (timings) {
            await admin.from('wird_devices').update({ cached_prayer_date: local.date, cached_prayer_times: timings }).eq('device_id', device.device_id);
          }
        }

        if (timings) {
          for (const [key, arabic] of PRAYERS) {
            const eventKey = `${local.date}:${key}`;
            if (timings[key] === local.time && device.last_prayer_key !== eventKey) {
              await notify(device.subscription, 'وِرد', `حان الآن وقت الصلاة\n${adviceFor(eventKey)}`, `prayer-${eventKey}`, requestOrigin(req));
              await admin.from('wird_devices').update({ last_prayer_key: eventKey }).eq('device_id', device.device_id);
              device.last_prayer_key = eventKey;
              sent++;
            }
          }
        }

        if (device.morning_adhkar_enabled !== false && device.morning_adhkar_time === local.time && device.last_morning_adhkar_date !== local.date) {
          await notify(device.subscription, 'حان وقت أذكار الصباح', 'ابدأ يومك بذكر الله. افتح وِرد لقراءة أذكار الصباح.', `adhkar-morning-${local.date}`, requestOrigin(req));
          await admin.from('wird_devices').update({ last_morning_adhkar_date: local.date }).eq('device_id', device.device_id);
          device.last_morning_adhkar_date = local.date;
          sent++;
        }
        if (device.evening_adhkar_enabled !== false && device.evening_adhkar_time === local.time && device.last_evening_adhkar_date !== local.date) {
          await notify(device.subscription, 'حان وقت أذكار المساء', 'اختم يومك بذكر الله. افتح وِرد لقراءة أذكار المساء.', `adhkar-evening-${local.date}`, requestOrigin(req));
          await admin.from('wird_devices').update({ last_evening_adhkar_date: local.date }).eq('device_id', device.device_id);
          device.last_evening_adhkar_date = local.date;
          sent++;
        }

        const complete = device.completed_on === local.date;
        if (device.reminder_enabled && !complete && device.reminder_time === local.time && device.last_reminder_date !== local.date) {
          await notify(device.subscription, 'تذكير ورد اليوم', 'حان وقت وردك اليومي. افتح وِرد وأكمل قراءتك.', `wird-${local.date}`, requestOrigin(req));
          await admin.from('wird_devices').update({ last_reminder_date: local.date }).eq('device_id', device.device_id);
          sent++;
        }

        // تذكير التحدي اليومي: تحدي شغّال، المستخدم عضو فيه، ولسه ما خلصهوش.
        if (device.challenge_reminder_enabled !== false && device.challenge_reminder_time === local.time && device.last_challenge_reminder_date !== local.date) {
          const picked = device.user_id ? await pickChallenge(admin, device.user_id, local.date) : null;
          if (picked) {
            const left = remainingPhrase(picked.remaining, picked.kind, picked.unit);
            const lastDay = String(picked.ends_on) === local.date;
            const body = lastDay
              ? `آخر يوم في التحدي — باقي لك ${left} من ${arabicNumber(picked.target)}. كمّل من هنا.`
              : `باقي لك ${left} من ${arabicNumber(picked.target)}. كمّل من هنا.`;
            const name = String(picked.name || '').trim();
            const title = name.startsWith('تحدي') ? name : `تحدي «${name}»`;
            await notify(device.subscription, title, body, `challenge-${local.date}`, requestOrigin(req), `/?c=${picked.id}`);
            await admin.from('wird_devices').update({ last_challenge_reminder_date: local.date }).eq('device_id', device.device_id);
            device.last_challenge_reminder_date = local.date;
            sent++;
          }
        }

        // تذكير الدعاء اليومي: وقته يحدده صاحب التطبيق من صفحة المالك، ويُحسب بتوقيت القاهرة.
        // لو الإعداد مقفول لا يُرسل لأحد. الغياب أو الخطأ = الافتراضي ٩:٣٠ م.
        if (dua.enabled && duaLocal.time === dua.time && device.last_dua_reminder_date !== duaLocal.date) {
          await notify(device.subscription, 'دعاء لصاحب التطبيق', 'دعاء بظهر الغيب في دقيقة. افتح وِرد واضغط «دعاء بظهر الغيب».', `dua-${duaLocal.date}`, requestOrigin(req), '/?dua=1');
          await admin.from('wird_devices').update({ last_dua_reminder_date: duaLocal.date }).eq('device_id', device.device_id);
          device.last_dua_reminder_date = duaLocal.date;
          sent++;
        }
      } catch (error) {
        failed++;
        const status = error?.statusCode;
        if (status === 404 || status === 410) {
          await admin.from('wird_devices').update({ subscription: null }).eq('device_id', device.device_id);
        } else console.error('cron device', device.device_id, error);
      }
    }
    return send(res, 200, { ok: true, checked: devices?.length || 0, sent, failed });
  } catch (error) {
    console.error('cron', error);
    return send(res, 500, { error: 'Cron job failed' });
  }
};
