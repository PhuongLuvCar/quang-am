/* Cache only the static files needed to reopen the reader offline. */
const NAME='quang-am-github-v8';
const SHELL=['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','./icon.svg'];
const BASE=new URL(self.registration.scope);
const ASSETS=new Set(SHELL.map(path=>new URL(path,BASE).href));
self.addEventListener('install',event=>{event.waitUntil(caches.open(NAME).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('quang-am-github-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  const staticAsset=ASSETS.has(url.href);
  if(req.method!=='GET'||(!staticAsset&&(req.mode!=='navigate'||url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))))return;
  event.respondWith((async()=>{
    try{const response=await fetch(req);if(staticAsset&&response.ok){const clone=response.clone();event.waitUntil(caches.open(NAME).then(c=>c.put(req,clone)));}return response;}
    catch{
      const cache=await caches.open(NAME);
      const fallback=req.mode==='navigate'?new URL('./index.html',BASE).href:req;
      return (await cache.match(fallback))||Response.error();
    }
  })());
});
