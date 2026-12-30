// Service worker : sert les fichiers dechiffres sous le chemin virtuel app/
// La cle et le manifeste ne vivent qu'en memoire (jamais sur disque) :
// fermer le navigateur = reverrouiller le site.
let key = null, manifest = null;
const scopePath = new URL(self.registration.scope).pathname; // ex. /arbre-familial/

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'unlock') { key = e.data.key; manifest = e.data.manifest; }
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // polices, tuiles de carte... : reseau normal
  const rel = decodeURIComponent(url.pathname.slice(scopePath.length));
  if (!rel.startsWith('app/')) return; // page de deverrouillage, meta, sw : reseau normal
  e.respondWith((async () => {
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
