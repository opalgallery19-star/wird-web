'use strict';
// بناء حمولة إشعار الويب — بلا اعتماديات، حتى يمكن اختباره وحده.
const ADVICE = ['كل سجدة خطوة للجنة', 'صلاتك راحة قلبك', 'الصلاة نور', 'قرة عين', 'طمأنينة القلب', 'بها تفلح', 'نور على نور'];

function adviceFor(seed) {
  const text = String(seed || '');
  // السطر المختار هو الافتراضي، وأول صلاة في اليوم (الفجر) تظهر به دائمًا.
  if (!text || /:Fajr$/.test(text)) return ADVICE[0];
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1000003;
  return ADVICE[h % ADVICE.length];
}

function absoluteIcon(origin, path) {
  const base = String(origin || '').replace(/\/+$/, '');
  return base + '/' + String(path || 'icon-192.png').replace(/^\/+/, '');
}

function buildPushPayload({ title, body, tag, origin, url }) {
  return {
    title: title || 'وِرد',
    body: String(body || ''),
    tag: tag || 'wird-notification',
    url: url || '/',
    icon: absoluteIcon(origin, 'icon-192.png'),
    badge: absoluteIcon(origin, 'img/badge-96.png'),
    renotify: false
  };
}

module.exports = { buildPushPayload, adviceFor, absoluteIcon, ADVICE };
