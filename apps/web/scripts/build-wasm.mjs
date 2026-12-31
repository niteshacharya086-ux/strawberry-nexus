import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const out = resolve(root, 'apps/web/src/wasm')
const lock = readFileSync(resolve(root, 'Cargo.lock'), 'utf8')
const version = lock.match(/name = "wasm-bindgen"\r?\nversion = "([^"]+)"/)?.[1]
if (!version) throw new Error('Cannot determine wasm-bindgen version from Cargo.lock')
const cli = process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen'
const installed = execFileSync(cli, ['--version'], { encoding: 'utf8' }).trim()
if (installed !== 'wasm-bindgen ' + version) {
  throw new Error('Install wasm-bindgen-cli version ' + version + ' to match Cargo.lock')
}
execFileSync('cargo', ['build', '-p', 'nexus-core', '--release', '--features', 'wasm', '--target', 'wasm32-unknown-unknown'], { cwd: root, stdio: 'inherit' })
mkdirSync(out, { recursive: true })
execFileSync(cli, [resolve(root, 'target/wasm32-unknown-unknown/release/nexus_core.wasm'), '--target', 'web', '--out-dir', out, '--out-name', 'nexus_core'], { cwd: root, stdio: 'inherit' })
