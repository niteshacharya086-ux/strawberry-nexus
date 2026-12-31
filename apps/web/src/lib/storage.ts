import { createLocalDatabase, result } from './local-db'
import type { Project } from './models'

export const DOCUMENT_VERSION = 6
const SNAPSHOT_LIMIT = 3
export interface StoredProject { id: string; schemaVersion: number; project: Project }
export interface Snapshot {
  id: string; projectId: string; createdAt: string; reason: 'automatic' | 'manual'
  schemaVersion: number; project: Project
}
export interface Operation {
  projectId: string; token: string; expectedRevision: number | null; createdAt: string
  schemaVersion: number; project: Project
}
export class StorageConflict extends Error {
  constructor(public readonly kind: 'duplicate' | 'revision' | 'pending', message: string) { super(message) }
}
export const localDb = createLocalDatabase()
/** Image bytes stay outside project JSON and are shared by local map copies. */
export async function storeMapBlob(id: string, blob: Blob): Promise<void> {
  await localDb.transaction(['mapBlobs'], 'readwrite', tx => result(tx.objectStore('mapBlobs').add({ id, blob })))
}
/** Explicit relinking may replace an unreadable local image after metadata checks. */
export async function replaceMapBlob(id: string, blob: Blob): Promise<void> {
  await localDb.transaction(['mapBlobs'], 'readwrite', tx => result(tx.objectStore('mapBlobs').put({ id, blob })))
}
export async function readMapBlob(id: string): Promise<Blob | undefined> {
  const entry = await localDb.transaction(['mapBlobs'], 'readonly', tx => result(tx.objectStore('mapBlobs').get(id) as IDBRequest<{ blob: Blob } | undefined>))
  return entry?.blob
}
const now = () => new Date().toISOString()
const id = () => crypto.randomUUID()
function record(project: Project): StoredProject {
  return { id: project.id, schemaVersion: DOCUMENT_VERSION, project }
}
function checkVersion(value: { schemaVersion: number }) {
  if (!value || value.schemaVersion !== DOCUMENT_VERSION) throw new Error('Unsupported local document version. The record was preserved.')
}
function checkRevision(current: StoredProject | undefined, expected: number | null) {
  if (current) checkVersion(current)
  if (current && (!current.project || current.id !== current.project.id || !Number.isSafeInteger(current.project.revision))) {
    throw new Error('The local project record is invalid. Export it from Recovery records before proceeding.')
  }
  if ((current?.project.revision ?? null) !== expected) {
    if (expected === null) throw new StorageConflict('duplicate', 'A project with this ID already exists. Import it as a separate copy.')
    throw new StorageConflict('revision', 'This project changed in another tab. Reload or export your unsaved changes.')
  }
}
async function getProject(tx: IDBTransaction, projectId: string) {
  return result(tx.objectStore('projects').get(projectId) as IDBRequest<StoredProject | undefined>)
}
async function addSnapshot(tx: IDBTransaction, project: Project, reason: Snapshot['reason']) {
  const store = tx.objectStore('snapshots')
  const snapshot: Snapshot = { id: id(), projectId: project.id, createdAt: now(), reason, schemaVersion: DOCUMENT_VERSION, project }
  await result(store.add(snapshot))
  const entries = await result(store.index('projectId').getAll(project.id) as IDBRequest<Snapshot[]>)
  // Keep the most recent snapshots. ID provides a deterministic tie breaker.
  const recognized = entries.filter(entry => entry.schemaVersion === DOCUMENT_VERSION &&
    typeof entry.createdAt === 'string' && entry.project?.id === entry.projectId &&
    Number.isSafeInteger(entry.project?.revision))
  recognized.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || (a.id === snapshot.id ? -1 : b.id === snapshot.id ? 1 : b.id.localeCompare(a.id)))
  for (const old of recognized.slice(SNAPSHOT_LIMIT)) await result(store.delete(old.id))
  return snapshot
}
/** Read versioned records without modifying malformed or future-version records. */
export async function readProjectRecords(): Promise<StoredProject[]> {
  return localDb.transaction(['projects'], 'readonly', tx => result(tx.objectStore('projects').getAll() as IDBRequest<StoredProject[]>))
}
export async function listProjects(): Promise<Project[]> {
  const records = await readProjectRecords()
  return records.map(item => { checkVersion(item); return item.project }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
/** Stage a durable intent, then atomically replace the project and snapshot its previous revision. */
export async function saveProject(project: Project, expectedRevision: number | null): Promise<void> {
  const operation: Operation = { projectId: project.id, token: id(), expectedRevision, createdAt: now(), schemaVersion: DOCUMENT_VERSION, project }
  await localDb.transaction(['projects', 'operations'], 'readwrite', async tx => {
    checkRevision(await getProject(tx, project.id), expectedRevision)
    const operations = tx.objectStore('operations')
    if (await result(operations.get(project.id))) throw new StorageConflict('pending', 'An interrupted save exists. Review recovery in File Manager.')
    await result(operations.add(operation))
  })
  await completeOperation(operation)
}
/** Resume only the specified intent and only if its base revision still matches. */
export async function completeOperation(operation: Operation, validate?: (project: Project) => void): Promise<void> {
  checkVersion(operation)
  await localDb.transaction(['projects', 'snapshots', 'operations'], 'readwrite', async tx => {
    const operations = tx.objectStore('operations')
    const saved = await result(operations.get(operation.projectId) as IDBRequest<Operation | undefined>)
    if (!saved || saved.token !== operation.token) throw new StorageConflict('pending', 'This recovery operation is no longer available.')
    checkVersion(saved)
    if (!saved.project || saved.project.id !== saved.projectId) throw new Error('Recovery record identity is invalid. The record was preserved.')
    if (!Number.isSafeInteger(saved.project.revision) || saved.project.revision < 0 ||
      (saved.expectedRevision !== null && saved.project.revision !== saved.expectedRevision + 1)) {
      throw new Error('Recovery revision is invalid. The record was preserved.')
    }
    validate?.(saved.project)
    const current = await getProject(tx, saved.projectId)
    checkRevision(current, saved.expectedRevision)
    if (current) await addSnapshot(tx, current.project, 'automatic')
    await result(tx.objectStore('projects').put(record(saved.project)))
    await result(operations.delete(saved.projectId))
  })
}
export async function listOperations(): Promise<Operation[]> {
  return localDb.transaction(['operations'], 'readonly', tx => result(tx.objectStore('operations').getAll() as IDBRequest<Operation[]>))
}
/** Discard only the operation the user reviewed. */
export async function discardOperation(projectId: string, token: string): Promise<void> {
  await localDb.transaction(['operations'], 'readwrite', async tx => {
    const store = tx.objectStore('operations')
    const operation = await result(store.get(projectId) as IDBRequest<Operation | undefined>)
    if (operation?.token !== token) throw new StorageConflict('pending', 'Recovery operation has changed.')
    await result(store.delete(projectId))
  })
}
export async function createSnapshot(projectId: string): Promise<Snapshot> {
  return localDb.transaction(['projects', 'snapshots'], 'readwrite', async tx => {
    const current = await getProject(tx, projectId)
    if (!current) throw new Error('Project not found')
    checkVersion(current)
    return addSnapshot(tx, current.project, 'manual')
  })
}
export async function listSnapshots(): Promise<Snapshot[]> {
  const snapshots = await localDb.transaction(['snapshots'], 'readonly', tx => result(tx.objectStore('snapshots').getAll() as IDBRequest<Snapshot[]>))
  return snapshots.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
}
export async function getStoredProject(projectId: string): Promise<StoredProject | undefined> {
  return localDb.transaction(['projects'], 'readonly', tx => getProject(tx, projectId))
}

function imageReferences(project: Project | undefined): Set<string> | null {
  if (!project || typeof project.id !== 'string' || !Array.isArray(project.boards)) return null
  try {
    const ids = new Set<string>()
    for (const asset of project.mapAssets ?? []) ids.add(asset.id)
    for (const board of [...project.boards, ...(project.mapVersions ?? []).map(v => v.board)]) {
      if (board.backgroundAssetId) ids.add(board.backgroundAssetId)
      for (const layer of board.layers) for (const element of layer.elements) {
        if (element.type === 'icon') ids.add(element.assetId)
      }
    }
    return [...ids].every(id => typeof id === 'string' && id.length > 0) ? ids : null
  } catch { return null }
}

/** Permanently remove an archived project and its snapshots in one transaction. */
export async function deleteArchivedProject(projectId: string, expectedRevision: number): Promise<void> {
  await localDb.transaction(['projects', 'snapshots', 'operations', 'mapBlobs'], 'readwrite', async tx => {
    const current = await getProject(tx, projectId)
    if (!current) throw new Error('Project no longer exists.')
    checkRevision(current, expectedRevision)
    if (!current.project.archived) throw new Error('Archive the project before permanently deleting it.')
    const operations = await result(tx.objectStore('operations').getAll() as IDBRequest<Operation[]>)
    if (operations.some(op => op.projectId === projectId)) throw new StorageConflict('pending', 'Resolve this project’s interrupted save before deleting it.')
    const snapshotsStore = tx.objectStore('snapshots')
    const snapshots = await result(snapshotsStore.getAll() as IDBRequest<Snapshot[]>)
    const projects = await result(tx.objectStore('projects').getAll() as IDBRequest<StoredProject[]>)
    const ownedSnapshots = snapshots.filter(s => s.projectId === projectId)
    const candidates = [current.project, ...ownedSnapshots.map(s => s.schemaVersion === DOCUMENT_VERSION ? s.project : undefined)].map(imageReferences)
    const remaining = [
      ...projects.filter(p => p.id !== projectId).map(p => p.schemaVersion === DOCUMENT_VERSION ? p.project : undefined),
      ...snapshots.filter(s => s.projectId !== projectId).map(s => s.schemaVersion === DOCUMENT_VERSION ? s.project : undefined),
      ...operations.map(op => op.schemaVersion === DOCUMENT_VERSION ? op.project : undefined),
    ]
    // Unknown records may still reference images. Preserve blobs whenever ownership is uncertain.
    const references = remaining.map(imageReferences)
    if (references.every(ids => ids !== null) && candidates.every(ids => ids !== null)) {
      const retained = new Set(references.flatMap(ids => [...(ids ?? [])]))
      const removable = new Set(candidates.flatMap(ids => [...(ids ?? [])]))
      for (const assetId of removable) if (!retained.has(assetId)) await result(tx.objectStore('mapBlobs').delete(assetId))
    }
    for (const snapshot of ownedSnapshots) await result(snapshotsStore.delete(snapshot.id))
    await result(tx.objectStore('projects').delete(projectId))
  })
}
