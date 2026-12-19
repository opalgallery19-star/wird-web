// نقطة واحدة للمجموعات: groups نفسه، وgroup-reminder.
// /api/groups يصل مباشرة بلا action فيُنفَّذ groups، و/api/group-reminder يصل
// عبر vercel.json بـ ?action=reminder. بقية معاملات الاستعلام (مثل groupId) تمرّ كما هي.
const { send } = require('../lib/supabase.cjs');

const actions = {
  groups: require('../lib/actions/groups.js'),
  reminder: require('../lib/actions/group-reminder.js')
};

module.exports = async function handler(req, res) {
  const action = String((req.query && req.query.action) || 'groups');
  const run = actions[action];
  if (!run) return send(res, 404, { error: 'Not found' });
  return run(req, res);
};

module.exports.actions = actions;
