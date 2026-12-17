const { send } = require('../lib/supabase.cjs');

module.exports = (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const url = process.env.SUPABASE_URL || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  if (!url) return send(res, 503, { error: 'SUPABASE_URL is missing' });
  return send(res, 200, {
    supabaseUrl: url,
    supabaseAnonKey: anonKey,
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || ''
  });
};
