const { getAdminClient, getUserFromRequest, send } = require('../lib/supabase.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const admin = getAdminClient();
    const user = await getUserFromRequest(req, admin);
    if (!user) return send(res, 401, { error: 'سجّل الدخول لمزامنة إحصائياتك.' });
    const date = String(req.body?.date || '');
    const rawPages = req.body?.pages;
    const earliest = new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10);
    const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < earliest || date > latest || !Array.isArray(rawPages) || rawPages.length > 604 || rawPages.some(n => !Number.isInteger(n) || n < 1 || n > 604)) {
      return send(res, 400, { error: 'بيانات صفحات القراءة غير صالحة.' });
    }
    const pages = [...new Set(rawPages)];
    if (pages.length) {
      const rows = pages.map(page_number => ({ user_id: user.id, stat_date: date, page_number }));
      const { error: pageError } = await admin.from('wird_user_daily_pages').upsert(rows, { onConflict: 'user_id,stat_date,page_number', ignoreDuplicates: true });
      if (pageError) throw pageError;
    }
    const { count, error: countError } = await admin.from('wird_user_daily_pages')
      .select('*', { count: 'exact', head: true }).eq('user_id', user.id).eq('stat_date', date);
    if (countError) throw countError;
    const { data, error } = await admin.rpc('sync_wird_daily_pages_count', {
      p_user_id: user.id,
      p_stat_date: date,
      p_pages_count: count || 0
    });
    if (error) throw error;
    return send(res, 200, { ok: true, pagesRead: data ?? count ?? 0 });
  } catch (error) {
    console.error('activity api', error);
    return send(res, 500, { error: 'تعذّرت مزامنة إحصائيات القراءة.' });
  }
};
