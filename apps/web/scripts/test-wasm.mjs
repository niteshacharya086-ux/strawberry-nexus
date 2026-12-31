import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import init, { validateProject, computeReport, exportProjectJson, importProjectJson } from '../src/wasm/nexus_core.js'
await init({ module_or_path: readFileSync(new URL('../src/wasm/nexus_core_bg.wasm', import.meta.url)) })
const project = JSON.parse(readFileSync(new URL('../../../tests/fixtures/project.json', import.meta.url), 'utf8'))
assert.equal(validateProject(project).ok, true)
assert.equal(computeReport(project).value.playerCount, project.players.length)
const exported = exportProjectJson(project, '2026-01-02T00:00:00Z')
assert.equal(exported.ok, true)
assert.equal(importProjectJson(exported.value).ok, true)
assert.equal(validateProject({}).ok, false)
console.log('WASM runtime smoke tests passed')
