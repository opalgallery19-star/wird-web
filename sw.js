const V='wird-v15',KEEP=['wird-audio','wird-fonts','wird-ayah'];
const SHELL=['./','index.html','manifest.webmanifest','styles.css','icon-192.png','icon-512.png','data/quran.json','data/adhkar.json','data/reciters.json','data/tafsir_map.json','data/rub_starts.json','data/qcf_pages.json','data/mushaf_pages.json','data/tajweed_words.json','fonts/AmiriQuran-Regular.ttf','fonts/IBMPlexSansArabic-Regular.woff2','fonts/IBMPlexSansArabic-Bold.woff2','fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2','fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2','fonts/amiri-arabic-400-normal.woff2','fonts/amiri-arabic-700-normal.woff2'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(V).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==V&&!KEEP.includes(key)).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('push',event=>{
  let data={};
  try{data=event.data?event.data.json():{}}catch{data={body:event.data?.text?.()||''}}
  const title=data.title||'وِرد';
  const options={body:data.body||'لديك تذكير من وِرد.',icon:'/icon-192.png',badge:'/icon-192.png',tag:data.tag||'wird-notification',renotify:false,data:{url:data.url||'/'}};
  event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||'/',self.location.origin).href;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
    for(const client of clients){if('focus'in client){client.navigate(target);return client.focus()}}
    return self.clients.openWindow(target);
  }));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  if(url.pathname.startsWith('/api/'))return;
  if(url.hostname==='verses.quran.foundation'){event.respondWith(caches.open('wird-fonts').then(cache=>cache.match(request).then(hit=>hit||fetch(request).then(response=>{if(response.ok)cache.put(request,response.clone());return response}))));return}
  event.respondWith(caches.match(request).then(hit=>hit||fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(V).then(cache=>cache.put(request,copy))}
    return response;
  }).catch(()=>request.mode==='navigate'?caches.match('index.html'):Response.error())));
});
