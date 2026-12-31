import { core } from './core'
import { newId } from './projects'
import { DOCUMENT_VERSION, getStoredProject, type Operation, type Snapshot } from './storage'
import type { Project } from './models'

export type ImportPreview = { project: Project; collision: 'none' | 'duplicate' | 'conflict' }
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>
    return '{' + Object.keys(object).sort().map(key => JSON.stringify(key) + ':' + canonical(object[key])).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'null'
}

/** Parse through the Rust validator before any storage write. */
export async function inspectImport(file: File): Promise<ImportPreview> {
  const project = core.importJson(await file.text())
  const existing = await getStoredProject(project.id)
  if (!existing) return { project, collision: 'none' }
  if (existing.schemaVersion === DOCUMENT_VERSION && existing.project) {
    try {
      // The Rust boundary fills defaults on older documents before comparison.
      const normalized = core.importJson(core.exportJson(existing.project))
      if (canonical(normalized) === canonical(project)) return { project, collision: 'duplicate' }
    } catch { /* A malformed local record remains a conflict. */ }
  }
  return { project, collision: 'conflict' }
}

/** IDs inside the aggregate remain scoped to the new project. */
export function copyProject(project: Project): Project {
  core.validate(project)
  const timestamp = new Date().toISOString()
  const copy = structuredClone(project)
  copy.id = newId()
  copy.guild.id = newId()
  copy.name = (project.name.slice(0, 249) + ' (copy)').trim()
  copy.revision = 0
  copy.createdAt = timestamp
  copy.updatedAt = timestamp
  core.validate(copy)
  return copy
}
export function validateSnapshot(snapshot: Snapshot): Project {
  if (snapshot.schemaVersion !== DOCUMENT_VERSION || snapshot.projectId !== snapshot.project?.id) {
    throw new Error('Snapshot version or project identity is invalid. The snapshot was preserved.')
  }
  core.validate(snapshot.project)
  return snapshot.project
}
export function validateOperation(operation: Operation): Project {
  if (operation.schemaVersion !== DOCUMENT_VERSION || operation.projectId !== operation.project?.id) {
    throw new Error('Recovery record version or project identity is invalid. The record was preserved.')
  }
  core.validate(operation.project)
  return operation.project
}
