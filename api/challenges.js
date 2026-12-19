// نقطة واحدة للتحديات: challenge-publish و challenge-progress.
// المسارَان القديمان يصلان إلى هنا عبر vercel.json بـ ?action=، والتنفيذ كما هو.
const { send } = require('../lib/supabase.cjs');

const actions = {
  publish: require('../lib/actions/challenge-publish.js'),
  progress: require('../lib/actions/challenge-progress.js')
};

module.exports = async function handler(req, res) {
  const action = String((req.query && req.query.action) || '');
  const run = actions[action];
  if (!run) return send(res, 404, { error: 'Not found' });
  return run(req, res);
};

module.exports.actions = actions;
