'use strict';
// إشعار المالك بكل دعوة جديدة تُسجَّل.
// القاعدة: فشل الإشعار لا يُفقد الدعوة ولا يغيّر رد الـAPI — كل شيء هنا داخل try/catch.
const webpush = require('web-push');
const { normalizePhone, getUserPhone } = require('./auth.cjs');
const { buildPushPayload } = require('./push-payload.cjs');

const ADMIN_ENV = 'WIRD_ADMIN_PHONE';
const TZ = 'Africa/Cairo';

// رقم المالك بصيغة E.164، أو null إن لم يُضبط.
function adminPhone() {
  return normalizePhone(process.env[ADMIN_ENV] || '');
}

// هل هذا المستخدم هو صاحب التطبيق؟ (الرقم من الجلسة مقابل متغير البيئة)
function isAdminUser(user) {
  const owner = adminPhone();
  if (!owner || !user) return false;
  return getUserPhone(user) === owner;
}

async function resolveAdminUserId(admin) {
  const phone = adminPhone();
  if (!phone) return null;
  const { data, error } = await admin.from('profiles').select('id').eq('phone', phone).maybeSingle();
  if (error) throw error;
  return data?.id || null;
}

function requestOrigin(req) {
  if (process.env.APP_ORIGIN) return process.env.APP_ORIGIN;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return host ? proto + '://' + host : '';
}

function cairoTime(date) {
  try {
    return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(date);
  } catch { return ''; }
}

// يبني حمولة الإشعار فقط، حتى يمكن اختبارها بلا شبكة.
function duaPayload({ actorName, at, origin, tag }) {
  const when = cairoTime(at || new Date());
  return buildPushPayload({
    title: 'دعوة بظهر الغيب',
    body: `${actorName || 'زائر'} دعا لك${when ? ' — ' + when : ''}`,
    tag: tag || 'dua-' + Date.now(),
    origin,
    url: '/dua-owner.html'
  });
}

async function notifyAdminOfDua({ admin, req, actorUserId, actorName, tag }) {
  const result = { skipped: null, sent: 0, failed: 0 };
  try {
    const adminId = await resolveAdminUserId(admin);
    if (!adminId) { result.skipped = 'no-admin-account'; return result; }
    // دعوة المالك نفسه لا تُرسل إليه: هو يعرف أنه دعا، والإشعار لن يفيده.
    if (actorUserId && actorUserId === adminId) { result.skipped = 'self'; return result; }
    const { data: devices, error } = await admin.from('wird_devices')
      .select('device_id,subscription').eq('user_id', adminId).not('subscription', 'is', null);
    if (error) throw error;
    if (!devices || !devices.length) { result.skipped = 'no-device'; return result; }
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_SUBJECT) {
      result.skipped = 'no-vapid'; return result;
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const payload = duaPayload({ actorName, at: new Date(), origin: requestOrigin(req), tag });
    for (const device of devices) {
      try {
        await webpush.sendNotification(device.subscription, JSON.stringify(payload));
        result.sent++;
      } catch (error) {
        result.failed++;
        const status = error?.statusCode;
        if (status === 404 || status === 410) await admin.from('wird_devices').update({ subscription: null }).eq('device_id', device.device_id);
        else console.error('dua admin push', device.device_id, error);
      }
    }
  } catch (error) {
    console.error('dua admin notify', error);
    result.skipped = result.skipped || 'error';
  }
  return result;
}

module.exports = { ADMIN_ENV, adminPhone, isAdminUser, resolveAdminUserId, notifyAdminOfDua, duaPayload, cairoTime, requestOrigin };
