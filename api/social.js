// نقطة واحدة للمجتمع: المجموعات وتذكيرها، صفحة المجتمع، ونشر التحدي وتقدّمه.
// كلها تشترك في نفس الشيء: جلسة مستخدم، جداول المجموعات، وإشعارات الويب.
// المسارات القديمة تصل إلى هنا عبر vercel.json بـ ?action=، والوحدات الأصلية تُنفَّذ كما هي.
const { send } = require('../lib/supabase.cjs');

const actions = {
  groups: require('../lib/actions/groups.js'),
  reminder: require('../lib/actions/group-reminder.js'),
  community: require('../lib/actions/community.js'),
  publish: require('../lib/actions/challenge-publish.js'),
  progress: require('../lib/actions/challenge-progress.js'),
  edit: require('../lib/actions/challenge-edit.js')
};

module.exports = async function handler(req, res) {
  const action = String((req.query && req.query.action) || 'groups');
  const run = actions[action];
  if (!run) return send(res, 404, { error: 'Not found' });
  return run(req, res);
};

module.exports.actions = actions;
