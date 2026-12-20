const VERSION='wird-offline-v126';
const KEEP=['wird-audio','wird-fonts','wird-ayah','wird-data','wird-mushaf'];
// البيانات الأساسية كاملة ومحلية: المصحف، الأذكار، البحث، التفسير، والخطوط.
const SHELL=[
  './','index.html','styles.css?v=110','manifest.webmanifest?v=82','icon-192.png','icon-512.png','fonts/UthmanicHafs1Ver18.woff2','img/badge-96.png','img/header_bg.jpg','img/home/hero-art.webp','img/home/reading-art.webp','img/home/home-stage.webp','img/home/nav-bg.webp','img/home/dua-card-plate.png','img/home/hd-bell.png','img/home/hd-user.png','img/home/nav-home-i-on.png','img/home/nav-home-i-off.png','img/home/nav-home-l-on.png','img/home/nav-home-l-off.png','img/home/nav-quran-i-on.png','img/home/nav-quran-i-off.png','img/home/nav-quran-l-on.png','img/home/nav-quran-l-off.png','img/home/nav-library-i-on.png','img/home/nav-library-i-off.png','img/home/nav-library-l-on.png','img/home/nav-library-l-off.png','img/home/nav-bell-i-on.png','img/home/nav-bell-i-off.png','img/home/nav-bell-l-on.png','img/home/nav-bell-l-off.png','img/home/nav-more-i-on.png','img/home/nav-more-i-off.png','img/home/nav-more-l-on.png','img/home/nav-more-l-off.png','img/splash.webp','img/login/arch-crown.png','img/login/wordmark.png','img/login/sprig.png','img/login/leaves-top-left.png','img/login/leaves-top-right.png','img/login/leaves-bottom-left.png','img/login/leaves-bottom-right.png','img/login/mosque.png','img/login/google-g.png',
  'data/quran.json','data/adhkar.json?v=71','data/reciters.json?v=67','data/tafsir_map.json','data/rub_starts.json','data/mushaf_pages.json','data/qcf_v4.json','data/tajweed_words.json',
  'fonts/AmiriQuran-Regular.ttf','fonts/IBMPlexSansArabic-Regular.woff2','fonts/IBMPlexSansArabic-Bold.woff2',
  'fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2','fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2',
  'fonts/amiri-arabic-400-normal.woff2','fonts/amiri-arabic-700-normal.woff2','fonts/Almarai-Regular.ttf','fonts/Almarai-Bold.ttf','icons/reciters/abdulbasit.jpg','icons/reciters/alafasy.jpg','icons/reciters/husary.jpg','icons/reciters/minshawi.jpg','icons/reciters/shatri.jpg'
];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(VERSION);
    // عنصر واحد مفقود لا يوقف التثبيت ولا يترك الجهاز على نسخة قديمة.
    await Promise.allSettled(SHELL.map(path=>cache.add(path)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key!==VERSION&&!KEEP.includes(key)).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('push',event=>{
  let data={};
  try{data=event.data?event.data.json():{}}catch{data={body:event.data?.text?.()||''}}
  const root=self.location.origin;
  const icon=data.icon||root+'/icon-192.png';
  const badge=data.badge||root+'/img/badge-96.png';
  const title=data.title||'وِرد';
  const body=data.body||'لديك تذكير من وِرد.';
  const url=data.url||'/';
  event.waitUntil((async()=>{
    await self.registration.showNotification(title,{
      body,icon,badge,tag:data.tag||'wird-notification',renotify:false,data:{url}
    });
    // نفس الإشعار يظهر داخل التطبيق إن كان مفتوحًا.
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    clients.forEach(client=>{try{client.postMessage({type:'wird-push',payload:{title,body,url}})}catch{}});
  })());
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
  if(request.method!=='GET')return;
  /* صفحات المصحف المصوّرة: تُخزّن أول ما تُفتح لتبقى دون إنترنت. */
  if((url.hostname==='raw.githubusercontent.com'||url.hostname==='cdn.jsdelivr.net')&&url.pathname.indexOf('/ayat/tajweed/')>=0){
    event.respondWith((async()=>{
      const cache=await caches.open('wird-mushaf');
      const hit=await cache.match(request,{ignoreSearch:true});
      if(hit)return hit;
      try{const r=await fetch(request);if(r.ok)cache.put(request,r.clone()).catch(()=>{});return r}
      catch{return (await cache.match(request,{ignoreSearch:true}))||Response.error()}
    })());
    return;
  }
  if(url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  if(request.mode==='navigate'){
    event.respondWith((async()=>{
      try{const response=await fetch(request,{cache:'no-store'});const cache=await caches.open(VERSION);cache.put('index.html',response.clone()).catch(()=>{});return response}
      catch{return (await caches.match('index.html'))||Response.error()}
    })());
    return;
  }
  // CSS وJS: الشبكة أولًا حتى لا يبقى تصميم قديم، والكاش عند انقطاع الشبكة.
  if(/\.(css|js)$/.test(url.pathname)){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request);
        if(response.ok){const cache=await caches.open(VERSION);cache.put(request,response.clone()).catch(()=>{})}
        return response;
      }catch{
        return (await caches.match(request))||(await caches.match(request,{ignoreSearch:true}))||Response.error();
      }
    })());
    return;
  }
  // الصور والخطوط والبيانات: cache-first لضمان العمل دون إنترنت.
  event.respondWith((async()=>{
    const hit=await caches.match(request);
    if(hit)return hit;
    try{
      const response=await fetch(request);
      if(response.ok){const cache=await caches.open(VERSION);cache.put(request,response.clone()).catch(()=>{})}
      return response;
    }catch{return Response.error()}
  })());
});
