/** IndexedDB primitives. This layer has no knowledge of Nexus domain records. */
export const DATABASE_NAME = 'strawberry-nexus'
export const DATABASE_VERSION = 7
export type StoreName = 'projects' | 'snapshots' | 'operations' | 'mapBlobs'

export function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

export function createLocalDatabase(factory: IDBFactory = indexedDB, name = DATABASE_NAME) {
  let connection: Promise<IDBDatabase> | undefined
  function open(): Promise<IDBDatabase> {
    if (!connection) {
      connection = new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open(name, DATABASE_VERSION)
        let abandoned = false
        request.onupgradeneeded = event => {
          const db = request.result
          if (event.oldVersion < 1) db.createObjectStore('projects', { keyPath: 'id' })
          if (event.oldVersion < 2) {
            const snapshots = db.createObjectStore('snapshots', { keyPath: 'id' })
            snapshots.createIndex('projectId', 'projectId')
            db.createObjectStore('operations', { keyPath: 'projectId' })
            // V1 stored bare project documents. Preserve every record during the upgrade.
            const store = request.transaction?.objectStore('projects')
            if (!store) { request.transaction?.abort(); return }
            const cursor = store.openCursor()
            cursor.onsuccess = () => {
              const entry = cursor.result
              if (!entry) return
              entry.update({ id: entry.primaryKey, schemaVersion: 6, project: entry.value })
              entry.continue()
            }
          }
          if (event.oldVersion < 5) db.createObjectStore('mapBlobs', { keyPath: 'id' })
          if (event.oldVersion >= 2 && event.oldVersion <= 6) {
            // Upgrade known envelopes and preserve future versions.
            for (const name of ['projects', 'snapshots', 'operations'] as const) {
              const store = request.transaction?.objectStore(name)
              if (!store) { request.transaction?.abort(); return }
              const cursor = store.openCursor()
              cursor.onsuccess = () => {
                const entry = cursor.result
                if (!entry) return
                if ([1, 2, 3, 4, 5].includes(entry.value?.schemaVersion)) entry.update({ ...entry.value, schemaVersion: 6 })
                entry.continue()
              }
            }
          }
        }
        request.onsuccess = () => {
          const db = request.result
          // A blocked request can eventually succeed after its caller has retried.
          if (abandoned) { db.close(); return }
          db.onversionchange = () => { db.close(); connection = undefined }
          resolve(db)
        }
        request.onerror = () => reject(request.error ?? new Error('Could not open local storage'))
        request.onblocked = () => {
          abandoned = true
          reject(new Error('Close other Nexus tabs to upgrade local storage'))
        }
      }).catch((error: unknown) => { connection = undefined; throw error })
    }
    return connection
  }
  async function transaction<T>(stores: StoreName[], mode: IDBTransactionMode, action: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    const db = await open()
    const tx = db.transaction(stores, mode)
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Local transaction was aborted'))
      tx.onerror = () => { /* onabort reports the failure */ }
    })
    // Attach a rejection handler immediately, including when an action throws.
    void done.catch(() => {})
    try {
      const value = await action(tx)
      await done
      return value
    } catch (error) {
      try { tx.abort() } catch { /* transaction already finished */ }
      await done.catch(() => {})
      throw error
    }
  }
  async function close() {
    const db = await connection
    db?.close()
    connection = undefined
  }
  return { open, transaction, close }
}
