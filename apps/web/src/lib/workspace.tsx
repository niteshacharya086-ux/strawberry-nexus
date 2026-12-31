import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { core, initializeCore } from './core'
import { DOCUMENT_VERSION, readProjectRecords, saveProject, completeOperation, discardOperation, createSnapshot, deleteArchivedProject, listOperations, type Operation, type Snapshot, type StoredProject } from './storage'
import { copyProject, validateOperation, validateSnapshot } from './data-management'
import { makeRequest, newProject } from './projects'
import type { Command, Project } from './models'

type Notice = { id: string; message: string; tone: 'success' | 'error' }
type Draft = { project: Project; expected: number }
export type RecordProblem = { record: StoredProject; message: string }
type Workspace = {
  status: 'loading' | 'ready' | 'error'; error: string; projects: Project[]; active: Project | undefined
  problems: RecordProblem[]; saveStatus: 'saved' | 'saving' | 'failed'; draft: Draft | null; pendingCount: number
  select: (id: string) => void; create: (name: string, guild: string) => Promise<void>
  execute: (command: Command, projectId?: string) => Promise<void>; importProject: (project: Project, asCopy: boolean) => Promise<void>
  snapshot: (id: string) => Promise<void>; restore: (snapshot: Snapshot) => Promise<void>
  deleteProject: (project: Project) => Promise<void>
  recover: (operation: Operation, asCopy: boolean) => Promise<void>; discardRecovery: (operation: Operation) => Promise<void>
  retrySave: () => Promise<void>; discardDraft: () => Promise<void>
  notify: (message: string, tone?: Notice['tone']) => void; notices: Notice[]; dismiss: (id: string) => void
  reducedMotion: boolean; setReducedMotion: (value: boolean) => void
}
const Context = createContext<Workspace | null>(null)
function motionPreference() {
  try { return localStorage.getItem('nexus-reduced-motion') === 'true' } catch { return false }
}
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Workspace['status']>('loading')
  const [error, setError] = useState('')
  const [projects, setProjects] = useState<Project[]>([])
  const [problems, setProblems] = useState<RecordProblem[]>([])
  const [activeId, setActiveId] = useState<string>()
  const [notices, setNotices] = useState<Notice[]>([])
  const [reducedMotion, setMotion] = useState(motionPreference)
  const [saveStatus, setSaveStatus] = useState<Workspace['saveStatus']>('saved')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pendingCount, setPendingCount] = useState(0)
  const saving = useRef(false)
  useEffect(() => {
    let mounted = true
    async function initialize() {
      await initializeCore()
      const [records, pending] = await Promise.all([readProjectRecords(), listOperations()])
      const valid: Project[] = []
      const invalid: RecordProblem[] = []
      for (const record of records) {
        try {
          if (record.schemaVersion !== DOCUMENT_VERSION || record.id !== record.project?.id) throw new Error('Unsupported version or mismatched project ID')
          core.validate(record.project)
          valid.push(record.project)
        } catch (reason) {
          invalid.push({ record, message: reason instanceof Error ? reason.message : 'Invalid local record' })
        }
      }
      valid.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      if (mounted) {
        setProjects(valid); setProblems(invalid); setPendingCount(pending.length); setActiveId(valid.find(p => !p.archived)?.id); setStatus('ready')
      }
    }
    void initialize().catch((reason: unknown) => {
      if (mounted) { setError(reason instanceof Error ? reason.message : 'Workspace initialization failed'); setStatus('error') }
    })
    return () => { mounted = false }
  }, [])
  const dismiss = useCallback((id: string) => setNotices(items => items.filter(n => n.id !== id)), [])
  const notify = useCallback((message: string, tone: Notice['tone'] = 'success') => {
    const id = crypto.randomUUID()
    setNotices(items => [...items.slice(-3), { id, message, tone }])
    window.setTimeout(() => dismiss(id), 5500)
  }, [dismiss])
  async function persist(project: Project, expected: number | null) {
    if (saving.current) throw new Error('A save is already in progress')
    if (draft) throw new Error('Resolve the unsaved draft before saving another change.')
    core.validate(project)
    saving.current = true
    setSaveStatus('saving')
    try {
      await saveProject(project, expected)
      setProjects(items => [project, ...items.filter(p => p.id !== project.id)])
      setActiveId(project.id)
      setSaveStatus('saved')
    } catch (reason) {
      try { setPendingCount((await listOperations()).length) } catch { /* preserve the original save error */ }
      if (expected !== null) { setDraft({ project, expected }); setSaveStatus('failed') }
      else setSaveStatus('saved')
      throw reason
    } finally { saving.current = false }
  }
  const create = async (name: string, guild: string) => {
    await persist(newProject(name, guild), null)
    notify('Project created on this device')
  }
  const active = projects.find(p => p.id === activeId)
  const execute = async (command: Command, projectId?: string) => {
    const target = projectId ? projects.find(p => p.id === projectId) : active
    if (!target) throw new Error('Select a project first')
    const change = core.apply(target, makeRequest(target, command))
    await persist(change.project, target.revision)
    notify('Changes saved locally')
  }
  const importProject = async (project: Project, asCopy: boolean) => {
    await persist(asCopy ? copyProject(project) : project, null)
    notify('Project imported locally')
  }
  const snapshot = async (id: string) => {
    await createSnapshot(id)
    notify('Backup snapshot created')
  }
  const deleteProject = async (project: Project) => {
    if (saving.current || draft) throw new Error('Resolve pending changes before deleting a project.')
    saving.current = true
    try {
      await deleteArchivedProject(project.id, project.revision)
      setProjects(items => items.filter(p => p.id !== project.id))
      setActiveId(id => id === project.id ? projects.find(p => p.id !== project.id && !p.archived)?.id : id)
      notify('Project permanently deleted')
    } finally { saving.current = false }
  }
  const restore = async (entry: Snapshot) => {
    await persist(copyProject(validateSnapshot(entry)), null)
    notify('Snapshot restored as a separate project')
  }
  const recover = async (operation: Operation, asCopy: boolean) => {
    if (draft) throw new Error('Resolve the unsaved draft before recovering another save.')
    const project = validateOperation(operation)
    if (asCopy) {
      await persist(copyProject(project), null)
      await discardOperation(operation.projectId, operation.token)
    } else {
      await completeOperation(operation, core.validate)
      setProjects(items => [project, ...items.filter(p => p.id !== project.id)])
      setActiveId(project.id)
    }
    setPendingCount((await listOperations()).length)
    notify('Interrupted save recovered')
  }
  const discardRecovery = async (operation: Operation) => {
    await discardOperation(operation.projectId, operation.token)
    setPendingCount((await listOperations()).length)
    notify('Recovery record discarded')
  }
  const retrySave = async () => {
    if (!draft || saving.current) return
    saving.current = true; setSaveStatus('saving')
    try {
      const pending = (await listOperations()).find(op => op.projectId === draft.project.id &&
        op.expectedRevision === draft.expected && JSON.stringify(op.project) === JSON.stringify(draft.project))
      if (pending) { validateOperation(pending); await completeOperation(pending, core.validate) }
      else await saveProject(draft.project, draft.expected)
      setProjects(items => [draft.project, ...items.filter(p => p.id !== draft.project.id)])
      setActiveId(draft.project.id); setDraft(null); setSaveStatus('saved')
      setPendingCount((await listOperations()).length)
      notify('Changes saved locally')
    } catch (reason) { setSaveStatus('failed'); throw reason }
    finally { saving.current = false }
  }
  const discardDraft = async () => {
    if (!draft) return
    const pending = (await listOperations()).find(op => op.projectId === draft.project.id &&
      op.expectedRevision === draft.expected && JSON.stringify(op.project) === JSON.stringify(draft.project))
    if (pending) await discardOperation(pending.projectId, pending.token)
    setDraft(null); setSaveStatus('saved'); window.location.reload()
  }
  const setReducedMotion = (value: boolean) => {
    setMotion(value)
    try { localStorage.setItem('nexus-reduced-motion', String(value)) } catch { notify('Preference could not be saved', 'error') }
  }
  return <Context.Provider value={{ status, error, projects, active, problems, saveStatus, draft, pendingCount, select: setActiveId,
    create, execute, importProject, snapshot, restore, deleteProject, recover, discardRecovery, retrySave, discardDraft,
    notify, notices, dismiss, reducedMotion, setReducedMotion }}>{children}</Context.Provider>
}
export function useWorkspace(): Workspace {
  const value = useContext(Context)
  if (!value) throw new Error('Workspace provider is required')
  return value
}
