// تعديل وحذف التحديات: مجتمع وِرد لصاحب التطبيق فقط، والمجموعة الخاصة لمالكها.
// الحذف ناعم: نخفي التحدي ولا نمسح تقدّم أحد.
const { getAdminClient, getUserFromRequest, send } = require('../supabase.cjs');
const { canManageChallenge, hasProgress } = require('../challenges.cjs');

const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
const KIND_UNIT = { tasbeeh: 'تسبيحة', read: 'صفحة', hifz: 'آية' };

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول أولًا.' });

    const body = req.body || {};
    const challengeId = body.challengeId;
    const action = String(body.action || 'update');
    if (!validUuid(challengeId)) return send(res, 400, { error: 'معرّف التحدي غير صالح.' });

    const { data: challenge, error: challengeError } = await admin.from('wird_challenges')
      .select('*').eq('id', challengeId).is('deleted_at', null).maybeSingle();
    if (challengeError) throw challengeError;
    if (!challenge) return send(res, 404, { error: 'التحدي غير موجود.' });

    const { data: group, error: groupError } = await admin.from('wird_groups')
      .select('id,name,is_public').eq('id', challenge.group_id).maybeSingle();
    if (groupError) throw groupError;
    if (!group) return send(res, 404, { error: 'المجموعة غير موجودة.' });

    let role = null;
    if (!group.is_public) {
      const { data: mine, error: mineError } = await admin.from('wird_group_members')
        .select('role').eq('group_id', group.id).eq('user_id', user.id).maybeSingle();
      if (mineError) throw mineError;
      role = mine?.role || null;
    }

    if (!canManageChallenge(user, group, role)) {
      return send(res, 403, {
        error: group.is_public
          ? 'تعديل أو حذف تحديات مجتمع وِرد متاح لصاحب التطبيق فقط.'
          : 'تعديل أو حذف التحدي متاح لمالك المجموعة فقط.'
      });
    }

    if (action === 'delete') {
      const { error } = await admin.from('wird_challenges')
        .update({ deleted_at: new Date().toISOString() }).eq('id', challenge.id);
      if (error) throw error;
      return send(res, 200, { ok: true, deleted: true, challengeId: challenge.id });
    }

    // تعديل
    const cleanName = String(body.name != null ? body.name : challenge.name).trim();
    if (cleanName.length < 2 || cleanName.length > 60) return send(res, 400, { error: 'اسم التحدي من ٢ إلى ٦٠ حرفًا.' });

    const wantsNumbers = body.kind != null || body.unit != null || body.target != null || body.days != null;
    const patch = { name: cleanName };
    let locked = false;
    if (wantsNumbers) {
      locked = await hasProgress(admin, challenge);
      if (locked) {
        return send(res, 409, { error: 'التحدي بدأ وفيه تقدّم مسجّل، فالاسم فقط يمكن تعديله. لو محتاج تغيّر الهدف أو المدة، احذفه وابدأ تحديًا جديدًا.' });
      }
      const challengeKind = String(body.kind != null ? body.kind : challenge.kind);
      if (!KIND_UNIT[challengeKind] && challengeKind !== 'other') return send(res, 400, { error: 'نوع التحدي غير معروف.' });
      const unitLabel = challengeKind === 'other'
        ? String(body.unit != null ? body.unit : (challenge.unit || '')).trim()
        : KIND_UNIT[challengeKind];
      if (challengeKind === 'other' && (unitLabel.length < 1 || unitLabel.length > 24)) {
        return send(res, 400, { error: 'اكتب وحدة التحدي من ١ إلى ٢٤ حرفًا.' });
      }
      const targetCount = Math.round(Number(body.target != null ? body.target : challenge.target_count));
      const dayCount = Math.round(Number(body.days != null ? body.days : challenge.days));
      if (!Number.isFinite(targetCount) || targetCount < 1 || targetCount > 1000000) return send(res, 400, { error: 'الهدف غير صالح.' });
      if (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 90) return send(res, 400, { error: 'مدة التحدي من يوم إلى ٩٠ يومًا.' });
      patch.kind = challengeKind;
      patch.unit = challengeKind === 'other' ? unitLabel : null;
      patch.target_count = targetCount;
      patch.days = dayCount;
      if (dayCount !== challenge.days) {
        const start = new Date(challenge.starts_on + 'T00:00:00Z');
        patch.ends_on = new Date(start.getTime() + (dayCount - 1) * 86400000).toISOString().slice(0, 10);
      }
    }

    const { error: updateError } = await admin.from('wird_challenges').update(patch).eq('id', challenge.id);
    if (updateError) throw updateError;
    return send(res, 200, {
      ok: true,
      numbersLocked: locked,
      challenge: {
        id: challenge.id,
        name: patch.name,
        kind: patch.kind || challenge.kind,
        unit: patch.kind ? patch.unit : challenge.unit,
        target: patch.target_count || challenge.target_count,
        days: patch.days || challenge.days,
        startsOn: challenge.starts_on,
        endsOn: patch.ends_on || challenge.ends_on
      }
    });
  } catch (error) {
    console.error('challenge edit api', error);
    return send(res, 500, { error: 'تعذّر حفظ التغيير.' });
  }
};
