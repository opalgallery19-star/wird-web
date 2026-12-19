// نقطة واحدة لبياناتي: مزامنة إحصاءات القراءة، وملفي الشخصي.
// /api/activity و/api/profile يصلان إلى هنا عبر vercel.json بـ ?action=.
const { send } = require('../lib/supabase.cjs');

const actions = {
  activity: require('../lib/actions/activity.js'),
  profile: require('../lib/actions/profile.js')
};

module.exports = async function handler(req, res) {
  const action = String((req.query && req.query.action) || '');
  const run = actions[action];
  if (!run) return send(res, 404, { error: 'Not found' });
  return run(req, res);
};

module.exports.actions = actions;
