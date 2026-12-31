import { readFileSync } from 'node:fs'

const lock = readFileSync(new URL('../../../Cargo.lock', import.meta.url), 'utf8')
const version = lock.match(/name = "wasm-bindgen"\r?\nversion = "([^"]+)"/)?.[1]
if (!version) throw new Error('Cannot determine wasm-bindgen version from Cargo.lock')
process.stdout.write(version + '\n')
