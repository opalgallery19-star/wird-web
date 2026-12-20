'use strict';
// إعداد تذكير الدعاء: صف واحد في جدول wird_settings تحت مفتاح dua_reminder.
// الغياب أو الخطأ = الافتراضي (مشتغل ٩:٣٠ م)، وأي «إيقاف» لازم يكون مكتوبًا صراحة.
const DUA_SETTINGS_KEY = 'dua_reminder';
const DUA_REMINDER_DEFAULT = Object.freeze({ enabled: true, time: '21:30' });
// للتوافق مع الأماكن التي تقرأ الثابت القديم (حقل العرض في سجل الجهاز).
const DUA_REMINDER_TIME = DUA_REMINDER_DEFAULT.time;
const TZ = 'Africa/Cairo';

function normalizeTime(value) {
  const match = String(value || '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? match[1] + ':' + match[2] : null;
}

// من قيمة jsonb إلى إعداد صالح دائمًا.
function duaReminderFrom(value) {
  const fallback = { enabled: DUA_REMINDER_DEFAULT.enabled, time: DUA_REMINDER_DEFAULT.time };
  if (!value || typeof value !== 'object') return fallback;
  const time = normalizeTime(value.time) || fallback.time;
  // الإيقاف لا يحدث إلا بقيمة false صريحة.
  const enabled = value.enabled === false ? false : true;
  return { enabled, time };
}

async function loadDuaReminder(admin) {
  try {
    const { data, error } = await admin.from('wird_settings').select('value').eq('key', DUA_SETTINGS_KEY).maybeSingle();
    if (error || !data) return duaReminderFrom(null);
    return duaReminderFrom(data.value);
  } catch {
    return duaReminderFrom(null);
  }
}

async function saveDuaReminder(admin, setting) {
  const value = duaReminderFrom(setting);
  const row = { key: DUA_SETTINGS_KEY, value, updated_at: new Date().toISOString() };
  const { error } = await admin.from('wird_settings').upsert(row, { onConflict: 'key' });
  if (!error) return value;
  // لا قيد فريد على key (42P10) أو غياب الجدول (42P01): نجرّب التحديث ثم الإدراج
  // حتى لا يفشل الحفظ كله بسبب اختلاف في مخطط الجدول.
  const { data: existing, error: readError } = await admin.from('wird_settings')
    .select('key').eq('key', DUA_SETTINGS_KEY).maybeSingle();
  if (readError) throw readError;
  if (existing) {
    const { error: updError } = await admin.from('wird_settings')
      .update({ value, updated_at: row.updated_at }).eq('key', DUA_SETTINGS_KEY);
    if (updError) throw updError;
    return value;
  }
  const { error: insError } = await admin.from('wird_settings').insert(row);
  if (insError) throw insError;
  return value;
}

module.exports = {
  DUA_SETTINGS_KEY, DUA_REMINDER_DEFAULT, DUA_REMINDER_TIME, TZ,
  normalizeTime, duaReminderFrom, loadDuaReminder, saveDuaReminder
};
