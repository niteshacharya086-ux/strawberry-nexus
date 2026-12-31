import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const base = '/strawberry-nexus/'
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const assets = readdirSync(join(dist, 'assets'))
const wasm = assets.find(name => name.endsWith('.wasm'))
if (!wasm || !html.includes(base + 'assets/')) throw new Error('Pages base or WASM asset is missing')
for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const url = match[1]
  if (!url.startsWith(base) || !existsSync(join(dist, url.slice(base.length)))) {
    throw new Error('Invalid Pages asset path: ' + url)
  }
}
const scripts = assets.filter(name => name.endsWith('.js')).map(name => readFileSync(join(dist, 'assets', name), 'utf8')).join('\n')
const worker = readFileSync(join(dist, 'sw.js'), 'utf8')
if (!scripts.includes(base + 'assets/' + wasm) || !worker.includes('./assets/' + wasm)) {
  throw new Error('WASM is missing from the application or offline cache manifest')
}
console.log('Pages paths, WASM reference and offline manifest verified')
