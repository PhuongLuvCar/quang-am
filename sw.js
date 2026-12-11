/* Cache only the static files needed to reopen the reader offline. */
const NAME='quang-am-github-v2.0.0';
const SHELL=[
  './','./index.html','./styles.css','./app.js','./manifest.webmanifest','./icon.svg','./library.html',
  './library/library.css','./library/library.mjs','./library/core.mjs','./library/formats.mjs',
  './library/db.mjs','./library/backup.mjs','./library/reader.mjs',
  './vendor/fflate.mjs','./vendor/pdf.min.mjs','./vendor/pdf.worker.min.mjs','./vendor/pdf-resources.zip',
  './vendor/pdf-assets/jbig2.wasm','./vendor/pdf-assets/openjpeg.wasm','./vendor/pdf-assets/qcms_bg.wasm',
  './vendor/pdf-assets/openjpeg_nowasm_fallback.js','./vendor/pdf-assets/CGATS001Compat-v2-micro.icc'
];
const BASE=new URL(self.registration.scope);
const ASSETS=new Set(SHELL.map(path=>new URL(path,BASE).href));
self.addEventListener('install',event=>{
  const requests=[...ASSETS].map(url=>new Request(url,{cache:'reload'}));
  event.waitUntil(caches.open(NAME).then(cache=>cache.addAll(requests)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('quang-am-github-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))return;
  const key=req.mode==='navigate'?new URL(url.pathname,BASE).href:url.href;
  if(!ASSETS.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(NAME);
    return (await cache.match(key))||fetch(req);
  })());
});
