const V='wird-v10',KEEP=['wird-audio','wird-fonts'];
const SHELL=['./','index.html','manifest.webmanifest','styles.css','icon-192.png','icon-512.png','data/quran.json','data/adhkar.json','data/reciters.json','data/tafsir_map.json','data/rub_starts.json','data/qcf_pages.json','data/mushaf_pages.json','data/tajweed_words.json','fonts/AmiriQuran-Regular.ttf','fonts/IBMPlexSansArabic-Regular.woff2','fonts/IBMPlexSansArabic-Bold.woff2','fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2','fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2','fonts/amiri-arabic-400-normal.woff2','fonts/amiri-arabic-700-normal.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&!KEEP.includes(k)).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method==='GET'&&u.hostname==='verses.quran.foundation'){e.respondWith(caches.open('wird-fonts').then(c=>c.match(r).then(h=>h||fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res}))));return}
  if(r.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{
    if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}
    return res;
  }).catch(()=>r.mode==='navigate'?caches.match('index.html'):Response.error())));
});
