const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');

const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));

// ضغطة أو أكثر على عدّاد التحدي. يُرجع العدد الجديد والهدف وما بقي.
// للتسبيح والنوع الحر فقط؛ القراءة والحفظ يُحسبان من الإحصائيات المسجّلة.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });

    const challengeId = req.body?.challengeId;
    const delta = Math.round(Number(req.body?.delta));
    if (!validUuid(challengeId)) return send(res, 400, { error: 'معرّف التحدي غير صالح.' });
    if (!Number.isFinite(delta) || delta < 1 || delta > 5000) return send(res, 400, { error: 'عدد غير صالح.' });

    const { data: challenge, error: challengeError } = await admin.from('wird_challenges')
      .select('id,group_id,kind,target_count').eq('id', challengeId).is('deleted_at', null).maybeSingle();
    if (challengeError) throw challengeError;
    if (!challenge) return send(res, 404, { error: 'التحدي غير موجود.' });
    if (challenge.kind !== 'tasbeeh' && challenge.kind !== 'other') {
      return send(res, 400, { error: 'هذا التحدي يُحسب من قراءتك وحفظك المسجّل، لا بعدّاد.' });
    }

    const { data: membership, error: membershipError } = await admin.from('wird_group_members')
      .select('user_id').eq('group_id', challenge.group_id).eq('user_id', user.id).maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) return send(res, 403, { error: 'لست عضوًا في هذه المجموعة.' });

    const { data: done, error: rpcError } = await admin.rpc('increment_wird_challenge', {
      p_challenge_id: challengeId, p_user_id: user.id, p_delta: delta
    });
    if (rpcError) throw rpcError;
    if (done === null || done === undefined) return send(res, 400, { error: 'تعذّر تسجيل الضغطة.' });

    return send(res, 200, {
      ok: true,
      done: Number(done),
      target: challenge.target_count,
      remaining: Math.max(0, challenge.target_count - Number(done))
    });
  } catch (error) {
    console.error('challenge progress api', error);
    return send(res, 500, { error: 'تعذّر تسجيل الضغطة.' });
  }
};
