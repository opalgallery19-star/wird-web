// نقطة الدعاء: تسجيل دعوة (POST)، وقائمة المالك (GET عبر action=owner).
// /api/dua-owner يصل إلى هنا عبر vercel.json، و/api/dua نفسه بلا action فيُنفَّذ التسجيل.
const { send } = require('../lib/supabase.cjs');

const actions = {
  post: require('../lib/actions/dua.js'),
  owner: require('../lib/actions/dua-owner.js'),
  whoami: require('../lib/actions/dua-whoami.js'),
  reminder: require('../lib/actions/dua-reminder.js')
};

module.exports = async function handler(req, res) {
  const action = String((req.query && req.query.action) || 'post');
  const run = actions[action];
  if (!run) return send(res, 404, { error: 'Not found' });
  return run(req, res);
};

module.exports.actions = actions;
