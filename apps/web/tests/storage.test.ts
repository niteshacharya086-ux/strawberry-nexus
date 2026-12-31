import { beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { createLocalDatabase, result } from '../src/lib/local-db'
import { DOCUMENT_VERSION, completeOperation, createSnapshot, deleteArchivedProject, discardOperation, getStoredProject, listOperations, listProjects, listSnapshots, localDb, readMapBlob, saveProject, storeMapBlob, type Operation } from '../src/lib/storage'
import { newProject } from '../src/lib/projects'

beforeEach(async () => {
  await localDb.transaction(['projects', 'snapshots', 'operations', 'mapBlobs'], 'readwrite', async tx => {
    for (const name of ['projects', 'snapshots', 'operations', 'mapBlobs']) await result(tx.objectStore(name).clear())
  })
})

describe('versioned local storage', () => {
  it('deletes only an archived project and its snapshots, preserving shared images', async () => {
    const asset = { id: crypto.randomUUID(), name: 'map.png', mime: 'image/png', width: 1, height: 1, bytes: 1 }
    const unique = { ...asset, id: crypto.randomUUID() }
    const a = { ...newProject('A', 'Guild A'), mapAssets: [asset, unique] }
    const b = { ...newProject('B', 'Guild B'), mapAssets: [asset] }
    await storeMapBlob(asset.id, new Blob(['a']))
    await storeMapBlob(unique.id, new Blob(['b']))
    await saveProject(a, null); await saveProject(b, null)
    await createSnapshot(a.id); await createSnapshot(b.id)
    await expect(deleteArchivedProject(a.id, 0)).rejects.toThrow('Archive')
    await saveProject({ ...a, archived: true, revision: 1 }, 0)
    await expect(deleteArchivedProject(a.id, 0)).rejects.toThrow('another tab')
    await deleteArchivedProject(a.id, 1)
    expect(await getStoredProject(a.id)).toBeUndefined()
    expect(await getStoredProject(b.id)).toBeTruthy()
    expect((await listSnapshots()).map(s => s.projectId)).toEqual([b.id])
    expect(await readMapBlob(asset.id)).toBeTruthy()
    expect(await readMapBlob(unique.id)).toBeUndefined()
  })
  it('does not delete a project with an interrupted save', async () => {
    const project = { ...newProject('A', 'Guild'), archived: true }
    await saveProject(project, null)
    const op: Operation = { projectId: project.id, token: crypto.randomUUID(), expectedRevision: 0,
      createdAt: new Date().toISOString(), schemaVersion: DOCUMENT_VERSION, project: { ...project, revision: 1 } }
    await localDb.transaction(['operations'], 'readwrite', tx => result(tx.objectStore('operations').add(op)))
    await expect(deleteArchivedProject(project.id, 0)).rejects.toThrow('interrupted save')
    expect(await getStoredProject(project.id)).toBeTruthy()
  })
  it('can reopen after a blocked upgrade is released', async () => {
    const factory = new IDBFactory()
    const request = factory.open('blocked-upgrade', 6)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('projects', { keyPath: 'id' })
      db.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('projectId', 'projectId')
      db.createObjectStore('operations', { keyPath: 'projectId' })
      db.createObjectStore('mapBlobs', { keyPath: 'id' })
    }
    const old = await result(request)
    const db = createLocalDatabase(factory, 'blocked-upgrade')
    await expect(db.open()).rejects.toThrow('Close other Nexus tabs')
    old.close()
    const reopened = await db.open()
    expect(reopened.version).toBe(7)
    await db.close()
  })
  it('migrates version 5 project and recovery envelopes while preserving image blobs', async () => {
    const factory = new IDBFactory()
    const request = factory.open('v5-migration', 5)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('projects', { keyPath: 'id' })
      db.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('projectId', 'projectId')
      db.createObjectStore('operations', { keyPath: 'projectId' })
      db.createObjectStore('mapBlobs', { keyPath: 'id' })
    }
    const old = await result(request), project = newProject('Legacy', 'Guild')
    await new Promise<void>((resolve, reject) => {
      const tx = old.transaction(['projects', 'operations', 'mapBlobs'], 'readwrite')
      tx.objectStore('projects').put({ id: project.id, schemaVersion: 4, project })
      tx.objectStore('operations').put({ projectId: project.id, schemaVersion: 4, project })
      tx.objectStore('mapBlobs').put({ id: 'image', blob: new Blob(['image']) })
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error)
    })
    old.close()
    const db = createLocalDatabase(factory, 'v5-migration')
    await db.transaction(['projects', 'operations', 'mapBlobs'], 'readonly', async tx => {
      expect((await result(tx.objectStore('projects').get(project.id))).schemaVersion).toBe(DOCUMENT_VERSION)
      expect((await result(tx.objectStore('operations').get(project.id))).schemaVersion).toBe(DOCUMENT_VERSION)
      expect((await result(tx.objectStore('mapBlobs').get('image'))).blob).toBeTruthy()
    })
    await db.close()
  })
  it('keeps multiple projects and rejects duplicate IDs and stale revisions', async () => {
    const a = newProject('A', 'Guild A')
    const b = newProject('B', 'Guild B')
    await saveProject(a, null)
    await saveProject(b, null)
    await expect(saveProject(a, null)).rejects.toThrow('already exists')
    await expect(saveProject({ ...a, revision: 1 }, 10)).rejects.toThrow('another tab')
    await saveProject({ ...a, name: 'Updated', revision: 1 }, 0)
    expect((await listProjects()).map(p => p.name).sort()).toEqual(['B', 'Updated'])
  })
  it('backs up previous revisions atomically and limits snapshots per project', async () => {
    const project = newProject('A', 'Guild')
    await saveProject(project, null)
    for (let revision = 1; revision <= 5; revision++) {
      await saveProject({ ...project, revision }, revision - 1)
    }
    const snapshots = await listSnapshots()
    expect(snapshots).toHaveLength(3)
    expect(snapshots.some(s => s.project.revision === 4)).toBe(true)
    const manual = await createSnapshot(project.id)
    expect(manual.reason).toBe('manual')
    expect(manual.project.revision).toBe(5)
    expect(await listSnapshots()).toHaveLength(3)
    expect(await listOperations()).toHaveLength(0)
  })
  it('resumes an interrupted save only against its original revision', async () => {
    const project = newProject('A', 'Guild')
    await saveProject(project, null)
    const op: Operation = { projectId: project.id, token: crypto.randomUUID(), expectedRevision: 0,
      createdAt: new Date().toISOString(), schemaVersion: DOCUMENT_VERSION, project: { ...project, name: 'Recovered', revision: 1 } }
    await localDb.transaction(['operations'], 'readwrite', tx => result(tx.objectStore('operations').add(op)))
    await expect(saveProject({ ...project, revision: 1 }, 0)).rejects.toThrow('interrupted save')
    await completeOperation(op)
    expect((await listProjects())[0].name).toBe('Recovered')
    expect((await listSnapshots())[0].project.revision).toBe(0)
    expect(await listOperations()).toHaveLength(0)
    await expect(completeOperation(op)).rejects.toThrow('no longer available')
  })
  it('preserves conflicting or invalid recovery records without changing projects', async () => {
    const project = newProject('A', 'Guild')
    await saveProject(project, null)
    const op: Operation = { projectId: project.id, token: crypto.randomUUID(), expectedRevision: 9,
      createdAt: new Date().toISOString(), schemaVersion: DOCUMENT_VERSION, project: { ...project, revision: 10 } }
    await localDb.transaction(['operations'], 'readwrite', tx => result(tx.objectStore('operations').add(op)))
    await expect(completeOperation(op)).rejects.toThrow('another tab')
    expect((await listProjects())[0].revision).toBe(0)
    expect(await listSnapshots()).toHaveLength(0)
    expect(await listOperations()).toHaveLength(1)
    await expect(discardOperation(project.id, 'wrong-token')).rejects.toThrow('changed')
    await discardOperation(project.id, op.token)
    expect(await listOperations()).toHaveLength(0)
  })
  it('does not overwrite future or malformed stored documents', async () => {
    const project = newProject('A', 'Guild')
    await localDb.transaction(['projects'], 'readwrite', tx => result(tx.objectStore('projects').put({
      id: project.id, schemaVersion: 999, project,
    })))
    await expect(saveProject(project, null)).rejects.toThrow('Unsupported local document version')
    expect((await localDb.transaction(['projects'], 'readonly', tx => result(tx.objectStore('projects').get(project.id)))).schemaVersion).toBe(999)
  })
  it('preserves unrecognized snapshots and refuses invalid recovery payloads', async () => {
    const project = newProject('A', 'Guild')
    await saveProject(project, null)
    await localDb.transaction(['snapshots', 'operations'], 'readwrite', async tx => {
      await result(tx.objectStore('snapshots').put({ id: 'future', projectId: project.id, schemaVersion: 999 }))
      await result(tx.objectStore('operations').put({ projectId: project.id, token: 'invalid',
        expectedRevision: 0, schemaVersion: DOCUMENT_VERSION, project: { ...project, revision: 5 } }))
    })
    const [op] = await listOperations()
    await expect(completeOperation(op)).rejects.toThrow('Recovery revision is invalid')
    await discardOperation(project.id, 'invalid')
    for (let revision = 1; revision <= 4; revision++) {
      await saveProject({ ...project, revision }, revision - 1)
    }
    expect((await listSnapshots()).some(s => s.id === 'future')).toBe(true)
  })
  it('rolls back an aborted transaction', async () => {
    const project = newProject('A', 'Guild')
    await expect(localDb.transaction(['projects'], 'readwrite', async tx => {
      await result(tx.objectStore('projects').put({ id: project.id, schemaVersion: DOCUMENT_VERSION, project }))
      throw new Error('simulated interruption')
    })).rejects.toThrow('simulated interruption')
    expect(await listProjects()).toHaveLength(0)
  })
  it('migrates V1 records without dropping their contents', async () => {
    const factory = new IDBFactory()
    const project = newProject('Legacy', 'Guild')
    const request = factory.open('migration-test', 1)
    request.onupgradeneeded = () => { request.result.createObjectStore('projects', { keyPath: 'id' }) }
    const old = await result(request)
    await new Promise<void>((resolve, reject) => {
      const tx = old.transaction('projects', 'readwrite')
      tx.objectStore('projects').put(project)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    old.close()
    const db = createLocalDatabase(factory, 'migration-test')
    const migrated = await db.transaction(['projects'], 'readonly', tx => result(tx.objectStore('projects').get(project.id)))
    expect(migrated).toEqual({ id: project.id, schemaVersion: DOCUMENT_VERSION, project })
    await db.close()
  })
  it('upgrades V2 envelopes while retaining unknown future versions', async () => {
    const factory = new IDBFactory()
    const request = factory.open('v2-migration', 2)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('projects', { keyPath: 'id' })
      db.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('projectId', 'projectId')
      db.createObjectStore('operations', { keyPath: 'projectId' })
    }
    const old = await result(request)
    const project = newProject('Legacy', 'Guild')
    await new Promise<void>((resolve, reject) => {
      const tx = old.transaction(['projects', 'snapshots'], 'readwrite')
      tx.objectStore('projects').put({ id: project.id, schemaVersion: 1, project })
      tx.objectStore('snapshots').put({ id: 'future', projectId: project.id, schemaVersion: 99 })
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    old.close()
    const db = createLocalDatabase(factory, 'v2-migration')
    await db.transaction(['projects', 'snapshots'], 'readonly', async tx => {
      const migrated = await result(tx.objectStore('projects').get(project.id))
      const future = await result(tx.objectStore('snapshots').get('future'))
      expect(migrated).toEqual({ id: project.id, schemaVersion: DOCUMENT_VERSION, project })
      expect(future.schemaVersion).toBe(99)
    })
    await db.close()
  })
})
