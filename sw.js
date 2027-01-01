// Version v29 (1er janvier 2027) - service worker : sert les fichiers dechiffres sous le chemin virtuel app/
// La cle et le manifeste ne vivent qu'en memoire (jamais sur disque) :
// fermer le navigateur = reverrouiller le site.
let key = null, manifest = null, loading = null;
function loadFromIDB() {
  if (key && manifest) return Promise.resolve(true);
  if (!loading) loading = new Promise(resolve => {
    const open = indexedDB.open('arbre-prive', 2);
    open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains('kv')) open.result.createObjectStore('kv'); };
    open.onerror = () => resolve(false);
    open.onsuccess = () => {
      const req = open.result.transaction('kv').objectStore('kv').get('unlock');
      req.onerror = () => resolve(false);
      req.onsuccess = () => { try { open.result.close(); } catch (_) {}
        if (req.result) { key = req.result.key; manifest = req.result.manifest; resolve(true); }
        else resolve(false);
      };
    };
  }).finally(() => { loading = null; });
  return loading;
}
const scopePath = new URL(self.registration.scope).pathname; // ex. /arbre-familial/

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'reset') { key = null; manifest = null; loading = null; }
  if (e.data && e.data.type === 'unlock') {
    key = e.data.key; manifest = e.data.manifest;
    if (e.ports && e.ports[0]) e.ports[0].postMessage({ type: 'unlocked' });
  }
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // polices, tuiles de carte... : reseau normal
  const rel = decodeURIComponent(url.pathname.slice(scopePath.length));
  if (!rel.startsWith('app/')) return; // page de deverrouillage, meta, sw : reseau normal
  e.respondWith((async () => {
    if (!key || !manifest) await loadFromIDB();
    if (!key || !manifest) return Response.redirect(scopePath + 'index.html', 302);
    const logical = rel.slice(4) || 'index.html';
    const entry = manifest[logical];
    if (!entry) return new Response('Introuvable', { status: 404 });
    let txt = '';
    for (const part of [].concat(entry.f)) txt += await (await fetch(scopePath + part)).text();
    const enc = Uint8Array.from(atob(txt.replace(/\s/g,'')), c => c.charCodeAt(0));
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: enc.slice(0, 12) }, key, enc.slice(12));
      return new Response(plain, { headers: { 'Content-Type': entry.m, 'Cache-Control': 'no-store' } });
    } catch (_) {
      return new Response('Erreur de dechiffrement', { status: 500 });
    }
  })());
});
