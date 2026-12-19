// نقطة واحدة للمصادقة: login و signup و recovery و admin-recovery.
// كل مسار قديم يصل إلى هنا عبر vercel.json بـ ?action=، والدالة الأصلية تُنفَّذ كما هي
// بلا أي تغيير في العقد: نفس الطرق ونفس الحقول ونفس أكواد الحالة ونفس نصوص الأخطاء.
const { send } = require('../lib/supabase.cjs');

const actions = {
  login: require('../lib/actions/login.js'),
  signup: require('../lib/actions/signup.js'),
  recovery: require('../lib/actions/recovery.js'),
  'admin-recovery': require('../lib/actions/admin-recovery.js')
};

module.exports = async function handler(req, res) {
  const action = String((req.query && req.query.action) || '');
  const run = actions[action];
  if (!run) return send(res, 404, { error: 'Not found' });
  return run(req, res);
};

module.exports.actions = actions;
