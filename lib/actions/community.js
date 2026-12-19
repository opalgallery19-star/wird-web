const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { isAdminUser } = require('../dua-admin.cjs');
const { hasProgress } = require('../challenges.cjs');

const KINDS = ['read', 'hifz'];
const PERIODS = ['today', 'week', 'month'];
const shift = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

// صفحة المجتمع: التحدي النشط، أرقام اليوم، ترتيب التحديات، وأسماء الأعضاء.
// كل الأرقام مطلقة وتأتي من التحديات؛ لا نِسب ولا ورد شخصي.
module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });

    const kind = KINDS.includes(String(req.query.kind)) ? String(req.query.kind) : 'read';
    const period = PERIODS.includes(String(req.query.period)) ? String(req.query.period) : 'today';
    const today = shift(0);
    const since = period === 'today' ? today : period === 'week' ? shift(-6) : shift(-29);

    const { data: group, error: groupError } = await admin.from('wird_groups')
      .select('id,name,description,owner_id').eq('is_public', true).maybeSingle();
    if (groupError) throw groupError;
    if (!group) return send(res, 404, { error: 'المجتمع العام غير متاح بعد.' });

    const [{ data: mine }, { count: memberCount }] = await Promise.all([
      admin.from('wird_group_members').select('role').eq('group_id', group.id).eq('user_id', user.id).maybeSingle(),
      admin.from('wird_group_members').select('*', { count: 'exact', head: true }).eq('group_id', group.id)
    ]);
    const joined = !!mine;

    const payload = {
      ok: true,
      joined,
      // المجتمع العام: إنشاء التحديات لصاحب التطبيق فقط (والحجب الحقيقي في challenge-publish).
      canCreate: isAdminUser(user),
      group: { id: group.id, name: group.name, description: group.description, memberCount: memberCount || 0, myRole: mine?.role || null },
      challenge: null,
      today: { readers: 0, memorizers: 0, completers: 0 },
      ranking: [],
      roster: []
    };

    const { data: activeChallenges, error: challengeError } = await admin.from('wird_challenges')
      .select('*').eq('group_id', group.id).is('deleted_at', null).gte('ends_on', today)
      .order('created_at', { ascending: false }).limit(1);
    if (challengeError) throw challengeError;
    const challenge = activeChallenges && activeChallenges[0];
    if (challenge) {
      const { data: progress, error: progressError } = await admin.rpc('get_wird_challenge', { p_challenge_id: challenge.id, p_user_id: user.id });
      if (progressError) throw progressError;
      payload.challenge = {
        id: challenge.id,
        name: challenge.name,
        kind: challenge.kind,
        unit: challenge.unit || null,
        target: challenge.target_count,
        days: challenge.days,
        endsOn: challenge.ends_on,
        members: progress?.members || 0,
        done: progress?.done || 0,
        remaining: progress?.remaining ?? challenge.target_count
      };
      // هل بدأ التحدي وفيه تقدّم؟ يحدد إن كانت الأرقام قابلة للتعديل.
      if (payload.canCreate) payload.challenge.numbersLocked = await hasProgress(admin, challenge);
    }

    if (!joined) return send(res, 200, payload);

    const { data: memberRows, error: memberError } = await admin.from('wird_group_members')
      .select('user_id').eq('group_id', group.id);
    if (memberError) throw memberError;
    const memberIds = (memberRows || []).map(m => m.user_id);

    const [creditedToday, memorizedToday, completedToday, rankingRes, rosterRes] = await Promise.all([
      admin.from('wird_credited_pages').select('user_id').eq('stat_date', today).in('user_id', memberIds),
      admin.from('wird_user_daily_stats').select('user_id,memorized_verses').eq('stat_date', today).in('user_id', memberIds),
      admin.from('wird_devices').select('user_id').eq('completed_on', today).in('user_id', memberIds),
      admin.rpc('get_wird_challenge_leaderboard', { p_group_id: group.id, p_kind: kind, p_since: since, p_until: today }),
      admin.rpc('get_wird_challenge_leaderboard', { p_group_id: group.id, p_kind: 'read', p_since: shift(-29), p_until: today })
    ]);

    payload.today.readers = new Set((creditedToday.data || []).map(r => r.user_id)).size;
    payload.today.memorizers = new Set((memorizedToday.data || []).filter(r => Number(r.memorized_verses) > 0).map(r => r.user_id)).size;
    payload.today.completers = new Set((completedToday.data || []).map(r => r.user_id)).size;

    const rankRows = (rankingRes.data || []).filter(r => Number(r.done) > 0).sort((a, b) => Number(b.done) - Number(a.done)).slice(0, 3);
    const rosterRows = (rosterRes.data || []).filter(r => Number(r.done) > 0).sort((a, b) => Number(b.done) - Number(a.done)).slice(0, 5);
    const ids = [...new Set([...rankRows, ...rosterRows].map(r => r.user_id))];
    let names = new Map();
    if (ids.length) {
      const { data: profiles, error: profileError } = await admin.from('profiles').select('id,full_name').in('id', ids);
      if (profileError) throw profileError;
      names = new Map((profiles || []).map(p => [p.id, p.full_name || 'عضو']));
    }
    payload.ranking = rankRows.map(r => ({ name: names.get(r.user_id) || 'عضو', value: Number(r.done) }));
    payload.roster = rosterRows.map(r => ({ name: names.get(r.user_id) || 'عضو', value: Number(r.done) }));
    return send(res, 200, payload);
  } catch (error) {
    console.error('community api', error);
    return send(res, 500, { error: 'تعذّر تحميل المجتمع.' });
  }
};
