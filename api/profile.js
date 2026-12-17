const { getAdminClient, getUserFromRequest, send } = require('../lib/supabase.cjs');

module.exports = async (req, res) => {
  if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'يجب تسجيل الدخول برقم هاتف موثّق.' });

    if (req.method === 'POST') {
      const fullName = String(req.body?.fullName || '').trim().slice(0, 100);
      if (fullName.length < 2) return send(res, 400, { error: 'اكتب اسمًا صحيحًا.' });
      const { error } = await admin.from('profiles').upsert({
        id: user.id,
        full_name: fullName,
        phone: user.phone || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
      if (error) throw error;
      return send(res, 200, { ok: true, fullName, phone: user.phone || null });
    }

    const { data, error } = await admin.from('profiles').select('full_name').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return send(res, 200, { ok: true, fullName: data?.full_name || user.user_metadata?.full_name || '', phone: user.phone || null });
  } catch (error) {
    console.error('profile api', error);
    return send(res, 500, { error: 'تعذّر حفظ بيانات الحساب.' });
  }
};
