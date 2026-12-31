import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, FolderOpen, Plus, Upload, History } from 'lucide-react'
import { AsyncForm, Button, EmptyState, Field, Modal, PageHeading, Panel } from './ui'
import { navigate } from './navigation'
import { useWorkspace } from '../lib/workspace'
import { core } from '../lib/core'
import { inspectImport, validateSnapshot, type ImportPreview } from '../lib/data-management'
import { downloadJson, newId } from '../lib/projects'
import { listOperations, listSnapshots, type Operation, type Snapshot } from '../lib/storage'
import type { DialogKind } from './dialogs'
import type { ExternalVideo } from '../lib/models'

export function DataManager({ open }: { open: (kind: DialogKind) => void }) {
  const { projects, select, execute, importProject, snapshot, restore, deleteProject, recover, discardRecovery, problems, notify } = useWorkspace()
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [deleting, setDeleting] = useState<typeof projects[number] | null>(null)
  const [videoProject, setVideoProject] = useState<{ projectId: string; video?: ExternalVideo } | null>(null)
  const [busy, setBusy] = useState(false)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [operations, setOperations] = useState<Operation[]>([])
  const [loadError, setLoadError] = useState('')
  const refresh = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([listSnapshots(), listOperations()])
      setSnapshots(s); setOperations(o); setLoadError('')
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'Could not read recovery records') }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  async function run(action: () => Promise<void>) {
    setBusy(true)
    try { await action(); await refresh() }
    catch (error) { notify(error instanceof Error ? error.message : 'Local data operation failed', 'error') }
    finally { setBusy(false) }
  }
  async function inspect(file?: File) {
    if (!file) return
    if (file.size > 16 * 1024 * 1024 && !window.confirm('This large project may use substantial browser memory during import. Continue?')) {
      if (input.current) input.current.value = ''
      return
    }
    setBusy(true)
    try { setPreview(await inspectImport(file)) }
    catch (error) { notify(error instanceof Error ? error.message : 'Invalid project file', 'error') }
    finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  function exportProject(project: typeof projects[number], name: string) {
    try { downloadJson(name, core.exportJson(project)); notify('JSON export prepared') }
    catch (error) { notify(error instanceof Error ? error.message : 'Export failed', 'error') }
  }
  function exportRaw(value: unknown) {
    try { downloadJson('nexus-recovery-record.json', JSON.stringify(value, null, 2)) }
    catch { notify('Could not export recovery record', 'error') }
  }
  return <>
    <PageHeading eyebrow="MANAGEMENT" title="File Manager" description="Manage projects, backups and recovery on this device." actions={<>
      <Button icon={Upload} onClick={() => input.current?.click()} disabled={busy}>Import JSON</Button>
      <Button variant="primary" icon={Plus} onClick={() => open('project')}>Create project</Button></>} />
    <div className="data-warning"><strong>Local browser storage</strong><p>Projects do not automatically sync between devices. Clearing browser data or storage eviction can permanently remove projects and snapshots. Export JSON backups to a separate location.</p><p>Video files are external references and are never embedded in JSON backups.</p></div>
    <input ref={input} type="file" accept=".json,application/json" className="sr-only" aria-label="Import project JSON" onChange={e => void inspect(e.target.files?.[0])} />
    <Panel><div className="panel-heading"><h2>Project library</h2><span className="count-pill">{projects.length}</span></div>
      {projects.length === 0 ? <EmptyState icon={FolderOpen} title="Your library is empty" description="Create a project or import a Nexus JSON file." /> :
        <div className="project-list">{projects.map(p => <div className="library-row" key={p.id}>
          <span className="row-icon"><FolderOpen size={19} /></span><span className="row-main"><strong>{p.name}</strong><small>{p.guild.name}{p.archived ? ' · Archived' : ''}</small></span>
          <Button onClick={() => { select(p.id); navigate('guild') }}>Open</Button>
          <Button disabled={busy} onClick={() => void run(() => snapshot(p.id))}>Snapshot</Button>
          <Button disabled={p.archived} onClick={() => setVideoProject({ projectId: p.id })}>Video reference</Button>
          {p.archived && <Button disabled={busy} onClick={() => setDeleting(p)}>Delete permanently</Button>}
          <button className="icon-button" aria-label={'Export ' + p.name} title="Export JSON" onClick={() => exportProject(p, 'nexus-' + p.id + '.json')}><Download size={17} /></button>
        </div>)}</div>}
    </Panel>
    {deleting && <Modal title="Delete project permanently" description="This permanently removes the project and its local snapshots. This cannot be undone. Export a backup first if you need one." onClose={() => setDeleting(null)}>
      <AsyncForm submitLabel="Delete permanently" onClose={() => setDeleting(null)} onSubmit={async data => {
        if (data.get('confirmation') !== deleting.name) throw new Error('Enter the exact project name to confirm deletion.')
        await deleteProject(deleting)
        await refresh()
      }}>
        <Field label={'Type ' + deleting.name + ' to confirm'}><input name="confirmation" required autoComplete="off" /></Field>
      </AsyncForm>
    </Modal>}
    {projects.some(p => p.externalVideos?.length) && <Panel className="data-section">
      <div className="panel-heading"><h2>External video references</h2></div>
      {projects.flatMap(p => (p.externalVideos ?? []).map(video => <div className="library-row recovery-row" key={p.id + video.id}>
        <span className="row-main"><strong>{video.name}</strong><small>{p.name} · {video.location}</small></span>
        <Button disabled={p.archived} onClick={() => setVideoProject({ projectId: p.id, video })}>Edit reference</Button>
      </div>))}
    </Panel>}
    {videoProject && <Modal title={videoProject.video ? 'Edit video reference' : 'Add video reference'} description="Store a location for a video you manage externally. No video is uploaded or embedded." onClose={() => setVideoProject(null)}>
      <AsyncForm submitLabel="Save reference" onClose={() => setVideoProject(null)} onSubmit={async data => {
        await execute({ type: 'put_external_video', video: { id: videoProject.video?.id ?? newId(), name: String(data.get('name')).trim(), location: String(data.get('location')).trim() } }, videoProject.projectId)
        notify('Video reference saved')
      }}>
        <Field label="Video name"><input name="name" required maxLength={256} defaultValue={videoProject.video?.name} /></Field>
        <Field label="External location"><input name="location" required maxLength={2048} defaultValue={videoProject.video?.location} placeholder="File path or URL" /></Field>
      </AsyncForm>
    </Modal>}
    <Panel className="data-section"><div className="panel-heading"><h2>Backup snapshots</h2><History size={18} /></div>
      <p className="data-caption">The latest three snapshots per project are retained. Restore creates a separate project.</p>
      {snapshots.length === 0 ? <p className="data-caption">No snapshots yet.</p> : <div className="project-list">{snapshots.map(s =>
        <div className="library-row" key={s.id}><span className="row-main"><strong>{s.project?.name ?? 'Invalid snapshot'}</strong><small>{s.createdAt} · {s.reason}</small></span>
          <Button disabled={busy} onClick={() => void run(() => restore(s))}>Restore as copy</Button>
          <button className="icon-button" aria-label="Export snapshot" onClick={() => { try { exportProject(validateSnapshot(s), 'nexus-snapshot-' + s.id + '.json') } catch (e) { notify(e instanceof Error ? e.message : 'Invalid snapshot', 'error') } }}><Download size={17} /></button>
        </div>)}</div>}
    </Panel>
    <Panel className="data-section"><div className="panel-heading"><h2>Recovery records</h2></div>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {!loadError && !operations.length && !problems.length && <p className="data-caption">No interrupted saves or invalid project records found.</p>}
      {operations.map(op => <div className="library-row recovery-row" key={op.token}>
        <span className="row-main"><strong>{op.project?.name ?? 'Invalid recovery record'}</strong><small>Interrupted save · {op.createdAt}</small></span>
        <Button disabled={busy} onClick={() => void run(() => recover(op, false))}>Resume</Button>
        <Button disabled={busy} onClick={() => void run(() => recover(op, true))}>Recover as copy</Button>
        <Button onClick={() => exportRaw(op)}>Export record</Button>
        <Button disabled={busy} onClick={() => { if (window.confirm('Discard this interrupted save?')) void run(() => discardRecovery(op)) }}>Discard</Button>
      </div>)}
      {problems.map((p, index) => <div className="library-row recovery-row" key={p.record?.id ?? index}>
        <span className="row-main"><strong>Preserved invalid record</strong><small>{p.message}</small></span>
        <Button onClick={() => exportRaw(p.record)}>Export record</Button>
      </div>)}
    </Panel>
    {preview && <Modal title="Review import" description="The file has been validated. No local data has been changed." onClose={() => setPreview(null)}>
      <AsyncForm submitLabel={preview.collision === 'none' ? 'Import project' : 'Import as copy'} onClose={() => setPreview(null)} onSubmit={async () => {
        await importProject(preview.project, preview.collision !== 'none'); navigate('guild')
      }}>
        <div className="data-caption"><strong>{preview.project.name}</strong><p>{preview.project.players.length} players · {preview.project.teams.length} teams</p>
          {preview.collision !== 'none' && <p className="data-warning">A {preview.collision === 'duplicate' ? 'duplicate' : 'conflicting'} project ID already exists. Import will create a separate copy.</p>}
          <p>Media is referenced externally and is not included.</p></div>
      </AsyncForm>
    </Modal>}
  </>
}
