import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = new URL('../dist/', import.meta.url)
function filesAt(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? filesAt(path) : [path]
  })
}
const root = fileURLToPathCompat(dist)
const files = filesAt(root).filter(path => !path.endsWith('sw.js'))
const hash = createHash('sha256')
for (const path of files) hash.update(readFileSync(path))
const version = hash.digest('hex').slice(0, 16)
const urls = files.map(path => './' + relative(root, path).replaceAll('\\', '/'))
writeFileSync(join(root, 'sw.js'), `
const PREFIX = 'nexus-shell-' + encodeURIComponent(self.registration.scope) + '-';
const CACHE = PREFIX + ${JSON.stringify(version)};
const FILES = ${JSON.stringify(urls)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(cache => cache.match('./index.html', { ignoreVary: true })).then(hit => hit || fetch(event.request)));
  } else {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(event.request, { ignoreVary: true })).then(hit => hit || fetch(event.request)));
  }
});
`)
function fileURLToPathCompat(url) {
  return fileURLToPath(url)
}
