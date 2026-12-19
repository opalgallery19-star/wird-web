'use strict';
// قواعد إدارة التحديات: مين يقدر يعدّل/يحذف، وهل التحدي بدأ وفيه تقدّم مسجّل.
const { isAdminUser } = require('./dua-admin.cjs');

// هل هذا المستخدم يدير تحديات هذه المجموعة؟
// المجتمع العام: صاحب التطبيق فقط. المجموعة الخاصة: مالكها.
function canManageChallenge(user, group, role) {
  if (!user || !group) return false;
  if (group.is_public) return isAdminUser(user);
  return role === 'owner';
}

// هل فيه تقدّم مسجّل؟ لو الفحص نفسه فشل نعتبرها «بدأت» (إغلاق لا فتح):
// الأفضل أن يُمنع تعديل الأرقام بالخطأ من أن تتغيّر أرقام الناس بصمت.
async function hasProgress(admin, challenge) {
  try {
    if (challenge.kind === 'tasbeeh' || challenge.kind === 'other') {
      const { count, error } = await admin.from('wird_challenge_progress')
        .select('*', { count: 'exact', head: true }).eq('challenge_id', challenge.id);
      if (error) throw error;
      return (count || 0) > 0;
    }
    const { data: members, error: memberError } = await admin.from('wird_group_members')
      .select('user_id').eq('group_id', challenge.group_id);
    if (memberError) throw memberError;
    const ids = (members || []).map(m => m.user_id);
    if (!ids.length) return false;
    if (challenge.kind === 'read') {
      const { data, error } = await admin.from('wird_credited_pages')
        .select('user_id').in('user_id', ids)
        .gte('stat_date', challenge.starts_on).lte('stat_date', challenge.ends_on).limit(1);
      if (error) throw error;
      return (data || []).length > 0;
    }
    const { data, error } = await admin.from('wird_user_daily_stats')
      .select('memorized_verses').in('user_id', ids)
      .gte('stat_date', challenge.starts_on).lte('stat_date', challenge.ends_on).limit(50);
    if (error) throw error;
    return (data || []).some(row => Number(row.memorized_verses) > 0);
  } catch {
    return true;
  }
}

module.exports = { canManageChallenge, hasProgress };
