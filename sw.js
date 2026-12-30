const CACHE='kehrplan-2414-v1';
const RUNTIME='kehrplan-whisper-runtime-v1';
const ASSETS=['./','./index.html','./kaminofen.webp','./manifest.webmanifest','./icon-192.png','./icon-512.png','./whisper-worker.js','./whisper-ui.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(path=>new Request(path,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('kehrplan-')&&k!==CACHE&&k!==RUNTIME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  // Only public, versioned library/runtime files go in this separate cache.
  // Model weights are cached by Transformers.js; audio never enters fetch.
  if(u.origin==='https://cdn.jsdelivr.net'&&/^\/npm\/(?:@huggingface\/transformers@3\.8\.1(?:\/|$)|onnxruntime-web@\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\/|$))/.test(u.pathname)){
    e.respondWith(caches.open(RUNTIME).then(async c=>{const hit=await c.match(e.request);if(hit)return hit;const r=await fetch(e.request);if(r.ok)try{await c.put(e.request,r.clone());}catch(err){}return r;}));return;
  }
  if(u.origin!==self.location.origin)return;
  if(e.request.mode==='navigate'){
    e.respondWith(fetch(e.request,{cache:'no-cache'}).catch(()=>caches.open(CACHE).then(c=>c.match('./index.html'))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request).catch(()=>e.request.mode==='navigate'?caches.open(CACHE).then(c=>c.match('./index.html')):Response.error())));
});
