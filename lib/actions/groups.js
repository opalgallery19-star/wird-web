const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { getUserPhone } = require('../auth.cjs');
const { hasProgress } = require('../challenges.cjs');
const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
const jsonError = (res, status, message) => send(res, status, { error: message });

async function getSignedIn(req, admin, res) {
  const user = await getUserFromRequest(req, admin);
  if (!user) { jsonError(res, 401, 'سجّل الدخول أولًا.'); return null; }
  const { data: profile, error } = await admin.from('profiles')
    .select('full_name,phone,share_phone_private,allow_group_reminders').eq('id', user.id).maybeSingle();
  if (error) throw error;
  if (!profile?.full_name || !getUserPhone(user) || !profile?.phone) { jsonError(res, 403, 'أكمل اسمك ورقم هاتفك من صفحة «ملفي الشخصي».'); return null; }
  return { ...user, profile };
}

async function ensurePublicMember(admin, userId) {
  let { data: group, error } = await admin.from('wird_groups').select('id,name,description,is_public,is_system,invite_code,owner_id').eq('is_public', true).maybeSingle();
  if (error) throw error;
  if (!group) {
    const created = await admin.from('wird_groups').insert({ name: 'مجتمع ورد', description: 'المجتمع العام لجميع مستخدمي ورد.', is_public: true, is_system: true }).select('*').single();
    if (created.error) throw created.error;
    group = created.data;
  }
  const { error: memberError } = await admin.from('wird_group_members')
    .upsert({ group_id: group.id, user_id: userId, role: 'member' }, { onConflict: 'group_id,user_id', ignoreDuplicates: true });
  if (memberError) throw memberError;
  return group;
}

async function groupDetail(admin, user, groupId) {
  if (!validUuid(groupId)) return { status: 400, body: { error: 'معرّف المجموعة غير صالح.' } };
  const { data: group, error: groupError } = await admin.from('wird_groups').select('*').eq('id', groupId).maybeSingle();
  if (groupError) throw groupError;
  if (!group) return { status: 404, body: { error: 'المجموعة غير موجودة.' } };
  const { data: mine, error: mineError } = await admin.from('wird_group_members').select('role').eq('group_id', groupId).eq('user_id', user.id).maybeSingle();
  if (mineError) throw mineError;
  if (!mine) return { status: 403, body: { error: 'لست عضوًا في هذه المجموعة.' } };
  const { count: memberCount, error: countError } = await admin.from('wird_group_members').select('*', { count: 'exact', head: true }).eq('group_id', groupId);
  if (countError) throw countError;
  if (group.is_public) {
    return { status: 200, body: { ok: true, group: { id: group.id, name: group.name, description: group.description, isPublic: true, memberCount: null, myRole: mine.role }, members: [], leaderboard: null } };
  }

  const { data: memberships, error: membersError } = await admin.from('wird_group_members')
    .select('user_id,role,joined_at').eq('group_id', groupId).order('joined_at', { ascending: true });
  if (membersError) throw membersError;
  const ids = (memberships || []).map(m => m.user_id);
  const [{ data: profiles, error: profilesError }, { data: stats, error: statsError }, { data: myTodayStat, error: todayError }] = await Promise.all([
    admin.from('profiles').select('id,full_name,phone,share_phone_private,allow_group_reminders').in('id', ids),
    admin.rpc('get_wird_group_leaderboard', { p_group_id: groupId, p_since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10) }),
    admin.from('wird_user_daily_stats').select('memorized_verses').eq('user_id', user.id).eq('stat_date', new Date().toISOString().slice(0, 10)).maybeSingle()
  ]);
  if (profilesError) throw profilesError;
  if (statsError) throw statsError;
  if (todayError) throw todayError;
  const pmap = new Map((profiles || []).map(p => [p.id, p]));
  const totals = new Map((stats || []).map(row => [row.user_id, {
    pagesRead: Number(row.pages_read || 0),
    memorizedVerses: Number(row.memorized_verses || 0)
  }]));
  const members = (memberships || []).map(m => {
    const p = pmap.get(m.user_id) || {};
    const t = totals.get(m.user_id) || { pagesRead: 0, memorizedVerses: 0 };
    return { userId: m.user_id, role: m.role, fullName: p.full_name || 'مستخدم ورد',
      phone: p.share_phone_private === true ? p.phone : null,
      allowGroupReminders: p.allow_group_reminders !== false,
      pagesRead: t.pagesRead, memorizedVerses: t.memorizedVerses, isMe: m.user_id === user.id };
  });
  const { data: ownerProfile, error: ownerError } = await admin.from('profiles').select('full_name').eq('id', group.owner_id).maybeSingle();
  if (ownerError) throw ownerError;
  // تحديات المجموعة (غير المحذوفة). الأرقام تُقفل بعد أول تقدّم مسجّل.
  const { data: challengeRows, error: challengeRowsError } = await admin.from('wird_challenges')
    .select('id,name,kind,unit,target_count,days,starts_on,ends_on')
    .eq('group_id', groupId).is('deleted_at', null)
    .order('starts_on', { ascending: false }).limit(6);
  if (challengeRowsError) throw challengeRowsError;
  const challenges = [];
  for (const row of challengeRows || []) {
    challenges.push({
      id: row.id, name: row.name, kind: row.kind, unit: row.unit || null,
      target: row.target_count, days: row.days, startsOn: row.starts_on, endsOn: row.ends_on,
      numbersLocked: await hasProgress(admin, row)
    });
  }
  return { status: 200, body: { ok: true,
    group: { id: group.id, name: group.name, description: group.description, isPublic: false, inviteCode: group.invite_code, memberCount: memberCount || 0, myRole: mine.role, ownerName: ownerProfile?.full_name || '' },
    members, challenges, myTodayMemorized: Number(myTodayStat?.memorized_verses || 0), leaderboard: { periodDays: 30 } } };
}

module.exports = async (req, res) => {
  if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getSignedIn(req, admin, res);
    if (!user) return;
    await ensurePublicMember(admin, user.id);

    if (req.method === 'GET') {
      const groupId = req.query?.groupId || '';
      if (groupId) {
        const result = await groupDetail(admin, user, groupId);
        return send(res, result.status, result.body);
      }
      const { data: memberships, error: memberError } = await admin.from('wird_group_members')
        .select('group_id,role,joined_at').eq('user_id', user.id);
      if (memberError) throw memberError;
      const ids = (memberships || []).map(m => m.group_id);
      const { data: groups, error: groupsError } = await admin.from('wird_groups')
        .select('id,name,description,is_public,is_system,invite_code,owner_id,created_at').in('id', ids);
      if (groupsError) throw groupsError;
      const roles = new Map((memberships || []).map(m => [m.group_id, m.role]));
      const privateGroups = [];
      let publicGroup = null;
      for (const g of groups || []) {
        if (g.is_public) { publicGroup = { id: g.id, name: g.name, description: g.description, isPublic: true }; continue; }
        const { count, error: countErr } = await admin.from('wird_group_members').select('*', { count: 'exact', head: true }).eq('group_id', g.id);
        if (countErr) throw countErr;
        privateGroups.push({ id: g.id, name: g.name, description: g.description, isPublic: false, inviteCode: g.invite_code, memberCount: count || 0, myRole: roles.get(g.id) || 'member' });
      }
      return send(res, 200, { ok: true, profile: { fullName: user.profile.full_name }, publicGroup, groups: privateGroups });
    }

    const body = req.body || {};
    if (body.action === 'create') {
      const name = String(body.name || '').trim().slice(0, 60);
      const description = String(body.description || '').trim().slice(0, 240);
      if (name.length < 2) return jsonError(res, 400, 'اكتب اسم المجموعة (حرفان على الأقل).');
      const { count: ownedCount, error: ownedError } = await admin.from('wird_groups').select('*', { count: 'exact', head: true }).eq('owner_id', user.id).eq('is_public', false);
      if (ownedError) throw ownedError;
      if ((ownedCount || 0) >= 10) return jsonError(res, 429, 'يمكنك إنشاء ١٠ مجموعات خاصة كحد أقصى.');
      const { data: group, error } = await admin.from('wird_groups').insert({ name, description, owner_id: user.id, is_public: false, is_system: false }).select('id,name,description,is_public,invite_code').single();
      if (error) throw error;
      const { error: memberError } = await admin.from('wird_group_members').insert({ group_id: group.id, user_id: user.id, role: 'owner' });
      if (memberError) throw memberError;
      return send(res, 201, { ok: true, group: { id: group.id, name: group.name, description: group.description, isPublic: false, inviteCode: group.invite_code, memberCount: 1, myRole: 'owner' } });
    }
    if (body.action === 'joinPublic') {
      const group = await ensurePublicMember(admin, user.id);
      return send(res, 200, { ok: true, group: { id: group.id, name: group.name } });
    }
    if (body.action === 'join') {
      const code = String(body.inviteCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
      if (code.length < 6) return jsonError(res, 400, 'رابط أو كود الدعوة غير صالح.');
      const { data: group, error } = await admin.from('wird_groups').select('id,name,is_public').eq('invite_code', code).maybeSingle();
      if (error) throw error;
      if (!group || group.is_public) return jsonError(res, 404, 'لم نعثر على مجموعة خاصة بهذا الكود.');
      const { count: currentCount, error: countError } = await admin.from('wird_group_members').select('*', { count: 'exact', head: true }).eq('group_id', group.id);
      if (countError) throw countError;
      const { data: alreadyMember, error: alreadyError } = await admin.from('wird_group_members').select('user_id').eq('group_id', group.id).eq('user_id', user.id).maybeSingle();
      if (alreadyError) throw alreadyError;
      if (!alreadyMember && (currentCount || 0) >= 100) return jsonError(res, 429, 'وصلت المجموعة إلى الحد الأقصى وهو ١٠٠ عضو.');
      const { error: joinError } = await admin.from('wird_group_members').upsert({ group_id: group.id, user_id: user.id, role: 'member' }, { onConflict: 'group_id,user_id', ignoreDuplicates: true });
      if (joinError) throw joinError;
      return send(res, 200, { ok: true, group: { id: group.id, name: group.name } });
    }
    if (body.action === 'leave') {
      if (!validUuid(body.groupId)) return jsonError(res, 400, 'المجموعة غير صالحة.');
      const { data: group, error: gErr } = await admin.from('wird_groups').select('owner_id,is_public').eq('id', body.groupId).maybeSingle();
      if (gErr) throw gErr;
      if (!group || group.is_public) return jsonError(res, 400, 'لا يمكن مغادرة المجتمع العام.');
      if (group.owner_id === user.id) return jsonError(res, 400, 'منشئ المجموعة لا يمكنه مغادرتها قبل نقل الملكية.');
      const { error } = await admin.from('wird_group_members').delete().eq('group_id', body.groupId).eq('user_id', user.id);
      if (error) throw error;
      return send(res, 200, { ok: true });
    }
    if (body.action === 'memorize') {
      if (!validUuid(body.groupId)) return jsonError(res, 400, 'المجموعة غير صالحة.');
      const verses = Number(body.verses);
      if (!Number.isInteger(verses) || verses < 0 || verses > 1000) return jsonError(res, 400, 'أدخل إجماليًا من ٠ إلى ١٠٠٠ آية.');
      const { data: membership, error: mErr } = await admin.from('wird_group_members').select('group_id').eq('group_id', body.groupId).eq('user_id', user.id).maybeSingle();
      if (mErr) throw mErr;
      if (!membership) return jsonError(res, 403, 'يجب أن تكون عضوًا في المجموعة الخاصة.');
      const { data: group, error: groupErr } = await admin.from('wird_groups').select('is_public').eq('id', body.groupId).single();
      if (groupErr) throw groupErr;
      if (group.is_public) return jsonError(res, 400, 'لا تُسجّل أرقام الحفظ في المجتمع العام.');
      const { data, error } = await admin.rpc('set_wird_memorized_verses', { p_user_id: user.id, p_stat_date: new Date().toISOString().slice(0, 10), p_amount: verses });
      if (error) throw error;
      return send(res, 200, { ok: true, totalToday: data });
    }
    return jsonError(res, 400, 'العملية المطلوبة غير معروفة.');
  } catch (error) {
    console.error('groups api', error);
    return send(res, 500, { error: 'تعذّر تنفيذ العملية الخاصة بالمجموعات.' });
  }
};
