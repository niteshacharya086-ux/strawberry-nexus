import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Map as MapIcon } from 'lucide-react'
import { AsyncForm, Button, EmptyState, Field, Modal, PageHeading, Panel } from './ui'
import { MapCanvas, type MapTool } from './map-canvas'
import { LayerPanel } from './map-layers'
import { useWorkspace } from '../lib/workspace'
import { newId } from '../lib/projects'
import { around, identity, multiply, unionBounds } from '../lib/map/geometry'
import { cloneBoard, MapHistory } from '../lib/map/history'
import { importMapImage, loadMapImage } from '../lib/map/assets'
import { createScene, exportMapPng, labelsFor, renderBoard } from '../lib/map/render'
import type { Affine, Board, Element, MapAsset, Project } from '../lib/models'

function newBoard(name: string, width: number, height: number): Board {
  return { id: newId(), name, width, height, backgroundAssetId: null,
    settings: { gridSize: .05, showGrid: false, snap: false, backgroundColor: '#171b25' },
    groups: [], layers: [{ id: newId(), name: 'Layer 1', visible: true, locked: false, elements: [] }] }
}
type MapFormKind = 'create' | 'edit' | 'copy' | 'template'
function MapForm({ kind, board, close, saved }: { kind: MapFormKind; board?: Board; close: () => void; saved: (board: Board) => void }) {
  const { execute } = useWorkspace()
  return <Modal title={kind === 'edit' ? 'Map settings' : kind === 'template' ? 'Save map template' : kind === 'copy' ? 'Copy map' : 'Create map'} onClose={close}>
    <AsyncForm submitLabel="Save map" onClose={close} onSubmit={async data => {
      const name = String(data.get('name')).trim(), width = Number(data.get('width')), height = Number(data.get('height'))
      const next = kind === 'edit' && board ? structuredClone(board) : board ? cloneBoard(board, name, kind === 'template') : newBoard(name, width, height)
      next.name = name; next.width = width; next.height = height
      next.settings = { gridSize: Number(data.get('grid')), showGrid: data.has('gridVisible'), snap: data.has('snap'),
        backgroundColor: String(data.get('color')) }
      await execute({ type: 'put_board', board: next })
      saved(next)
    }}>
      <Field label="Map name"><input name="name" required maxLength={256} defaultValue={board ? board.name + (kind === 'edit' ? '' : ' copy') : ''} /></Field>
      <Field label="Width"><input name="width" type="number" min={1} max={65535} required defaultValue={board?.width ?? 1920} /></Field>
      <Field label="Height"><input name="height" type="number" min={1} max={65535} required defaultValue={board?.height ?? 1080} /></Field>
      <Field label="Grid size (normalized)"><input name="grid" type="number" min={.001} max={1} step="any" required defaultValue={board?.settings?.gridSize ?? .05} /></Field>
      <Field label="Background color"><input name="color" type="color" defaultValue={board?.settings?.backgroundColor ?? '#171b25'} /></Field>
      <label className="check-label"><input name="gridVisible" type="checkbox" defaultChecked={board?.settings?.showGrid} /> Show grid</label>
      <label className="check-label"><input name="snap" type="checkbox" defaultChecked={board?.settings?.snap} /> Snap to grid</label>
    </AsyncForm>
  </Modal>
}
function Preview({ board, project, images }: { board: Board; project: Project; images: Map<string, ImageBitmap> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current, ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const scale = Math.min(600/board.width, 350/board.height)
    el.width = Math.max(1, Math.round(board.width*scale)); el.height = Math.max(1, Math.round(board.height*scale))
    ctx.scale(scale, scale)
    renderBoard(ctx, board, createScene(board), images, labelsFor(project), { left: 0, top: 0, right: 1, bottom: 1 })
  }, [board, project, images])
  return <canvas ref={ref} className="map-preview" aria-label={'Preview of ' + board.name} />
}
function PhaseLink({ board, close }: { board: Board; close: () => void }) {
  const { active, execute } = useWorkspace()
  const [strategyId, setStrategyId] = useState(active?.strategies.find(s => s.phases.length)?.id ?? 'new')
  const [phaseId, setPhaseId] = useState('')
  if (!active) return null
  const strategy = active.strategies.find(s => s.id === strategyId)
  const phase = strategy?.phases.find(p => p.id === phaseId) ?? strategy?.phases[0]
  return <Modal title="Configure map for a phase" onClose={close}><AsyncForm submitLabel="Save configuration" onClose={close} onSubmit={async data => {
    const versionId = String(data.get('version') ?? '') || null
    if (!strategy || !phase) {
      const strategy = { id: newId(), name: String(data.get('strategyName')).trim(), phases: [{
        id: newId(), name: String(data.get('phaseName')).trim(), durationSeconds: Number(data.get('duration')), objectives: [], boardIds: [board.id], notes: '',
        mapConfigurations: [{ boardId: board.id, versionId }] }] }
      await execute({ type: 'put_strategy', strategy })
    } else {
      const next = { ...phase, boardIds: [...new Set([...phase.boardIds, board.id])],
        mapConfigurations: [...(phase.mapConfigurations ?? []).filter(c => c.boardId !== board.id), { boardId: board.id, versionId }] }
      await execute({ type: 'put_phase', strategyId: strategy.id, phase: next })
    }
  }}>
    <Field label="Strategy"><select value={strategyId} onChange={e => { setStrategyId(e.target.value); setPhaseId('') }}>
      <option value="new">New strategy</option>{active.strategies.filter(s => s.phases.length).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select></Field>
    {strategy ? <Field label="Phase"><select value={phase?.id ?? ''} onChange={e => setPhaseId(e.target.value)}>{strategy.phases.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field> :
      <><Field label="Strategy name"><input name="strategyName" required maxLength={256} /></Field>
        <Field label="Phase name"><input name="phaseName" required maxLength={256} /></Field>
        <Field label="Duration (seconds)"><input name="duration" type="number" min={1} max={86400} required /></Field></>}
    <Field label="Map version"><select name="version"><option value="">Current map</option>
      {(active.mapVersions ?? []).filter(v => v.boardId === board.id).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
  </AsyncForm></Modal>
}

export function TacticalMap() {
  const { active, execute, notify } = useWorkspace()
  const [boardId, setBoardId] = useState('')
  const [layerId, setLayerId] = useState('')
  const [tool, setTool] = useState<MapTool>('select')
  const [value, setValue] = useState('')
  const [selection, setSelection] = useState<string[]>([])
  const [form, setForm] = useState<{ kind: MapFormKind; board?: Board } | null>(null)
  const [dialog, setDialog] = useState<'version' | 'phase' | 'compare' | null>(null)
  const [compareId, setCompareId] = useState('')
  const [images, setImages] = useState(new Map<string, ImageBitmap>())
  const [imageRevision, setImageRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const histories = useRef(new Map<string, MapHistory>())
  const clipboard = useRef<Element[]>([])
  const viewport = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const assetMode = useRef<{ kind: 'background' | 'icon' | 'relink'; asset?: MapAsset }>({ kind: 'background' })
  const board = active?.boards.find(b => b.id === boardId) ?? active?.boards.find(b => !b.isTemplate)
  const layer = board?.layers.find(l => l.id === layerId) ?? board?.layers.find(l => l.visible && !l.locked)
  const compareBoard = active?.boards.find(b => b.id === compareId) ?? active?.mapVersions?.find(v => v.id === compareId)?.board
  const needed = useMemo(() => {
    const ids = new Set<string>()
    for (const b of [board, compareBoard]) if (b) {
      if (b.backgroundAssetId) ids.add(b.backgroundAssetId)
      for (const l of b.layers) for (const e of l.elements) if (e.type === 'icon') ids.add(e.assetId)
    }
    return [...ids].sort().join(',')
  }, [board, compareBoard])
  const imageCache = useRef(new Map<string, Promise<ImageBitmap | null>>())
  useEffect(() => {
    let mounted = true
    const ids = needed ? needed.split(',') : []
    const activeIds = new Set(ids)
    for (const [id, pending] of imageCache.current) {
      if (!activeIds.has(id)) {
        imageCache.current.delete(id)
        void pending.then(image => image?.close())
      }
    }
    for (const id of ids) if (!imageCache.current.has(id)) imageCache.current.set(id, loadMapImage(id).catch(() => null))
    void Promise.all(ids.map(async id => [id, await imageCache.current.get(id)] as const)).then(entries => {
      if (mounted) setImages(new Map(entries.filter((entry): entry is readonly [string, ImageBitmap] => Boolean(entry[1]))))
    })
    return () => { mounted = false }
  }, [needed, imageRevision])
  useEffect(() => {
    const cache = imageCache.current
    return () => { for (const pending of cache.values()) void pending.then(image => image?.close()); cache.clear() }
  }, [])
  function history(id: string) {
    let h = histories.current.get(id)
    if (!h) { h = new MapHistory(20); histories.current.set(id, h) }
    return h
  }
  async function save(next: Board, asset?: MapAsset, record = true): Promise<boolean> {
    if (!board || saving.current) { notify('A map save is already in progress.', 'error'); return false }
    saving.current = true; setBusy(true)
    const previous = board
    try {
      await execute(asset ? { type: 'put_board_asset', board: next, asset } : { type: 'put_board', board: next })
      if (record) history(previous.id).record(previous)
      return true
    } catch (e) { notify(e instanceof Error ? e.message : 'Map save failed', 'error'); return false }
    finally { saving.current = false; setBusy(false) }
  }
  async function undo(redo = false) {
    if (!board) return
    const h = history(board.id), next = redo ? h.peekRedo() : h.peekUndo()
    if (next && await save(next, undefined, false)) { if (redo) h.didRedo(board); else h.didUndo(board); setSelection([]) }
  }
  function selectedElements() {
    return board?.layers.filter(l => l.visible && !l.locked).flatMap(l => l.elements.filter(e => !e.locked && selection.includes(e.id))) ?? []
  }
  function replaceElements(fn: (e: Element) => Element) {
    if (!board) return
    const ids = new Set(selectedElements().map(e => e.id))
    void save({ ...board, layers: board.layers.map(l => ({ ...l, elements: l.elements.map(e => ids.has(e.id) ? fn(e) : e) })) })
  }
  function transform(t: Affine) {
    const elements = selectedElements()
    if (!elements.length) return
    const b = unionBounds(elements), matrix = around({ x: (b.left+b.right)/2, y: (b.top+b.bottom)/2 }, t)
    replaceElements(e => ({ ...e, transform: multiply(matrix, e.transform ?? identity) }))
  }
  function rotate() {
    if (!board) return
    const angle = Math.PI/12, c = Math.cos(angle), s = Math.sin(angle)
    transform({ a: c, b: s*board.width/board.height, c: -s*board.height/board.width, d: c, e: 0, f: 0 })
  }
  function copy() { clipboard.current = structuredClone(selectedElements()) }
  async function paste(elements = clipboard.current) {
    if (!board || !layer || layer.locked || !layer.visible || !elements.length) return
    const groupMap = new Map<string, string>()
    for (const e of elements) if (e.groupId && !groupMap.has(e.groupId)) groupMap.set(e.groupId, newId())
    const copies = elements.map(e => ({ ...structuredClone(e), id: newId(), groupId: e.groupId ? groupMap.get(e.groupId) ?? null : null,
      transform: multiply({ ...identity, e: .02, f: .02 }, e.transform ?? identity) }))
    const groups = [...(board.groups ?? []), ...[...groupMap.values()].map(id => ({ id, name: 'Pasted group' }))]
    if (await save({ ...board, groups, layers: board.layers.map(l => l.id === layer.id ? { ...l, elements: [...l.elements, ...copies] } : l) })) {
      setSelection(copies.map(e => e.id))
    }
  }
  function remove() {
    if (!board || !selection.length) return
    const ids = new Set(selectedElements().map(e => e.id))
    void save({ ...board, layers: board.layers.map(l => ({ ...l, elements: l.elements.filter(e => !ids.has(e.id)) })) })
      .then(ok => { if (ok) setSelection([]) })
  }
  function setGroup(ungroup: boolean) {
    if (!board || !selection.length) return
    const ids = new Set(selectedElements().map(e => e.id)), id = newId()
    const groups = ungroup ? board.groups ?? [] : [...(board.groups ?? []), { id, name: 'Group' }]
    void save({ ...board, groups, layers: board.layers.map(l => ({ ...l, elements: l.elements.map(e => ids.has(e.id) ? { ...e, groupId: ungroup ? null : id } : e) })) })
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.closest('input, textarea, select, dialog') || dialog || form) return
      const mod = event.ctrlKey || event.metaKey, k = event.key.toLowerCase()
      if (mod && ['z','y','c','v','d','g'].includes(k)) {
        event.preventDefault()
        if (k === 'z') void undo(event.shiftKey)
        if (k === 'y') void undo(true)
        if (k === 'c') copy()
        if (k === 'v') void paste()
        if (k === 'd') void paste(selectedElements())
        if (k === 'g') setGroup(event.shiftKey)
      } else if (k === 'delete' || k === 'backspace') { event.preventDefault(); remove() }
      else if (k === 'escape') setSelection([])
      else if (k === 'r') rotate()
      else if (['arrowleft','arrowright','arrowup','arrowdown'].includes(k) && selection.length) {
        event.preventDefault()
        const d = event.shiftKey ? .01 : .001
        replaceElements(e => ({ ...e, transform: multiply({ ...identity, e: k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0,
          f: k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0 }, e.transform ?? identity) }))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function chooseFile(kind: 'background' | 'icon' | 'relink', asset?: MapAsset) {
    assetMode.current = { kind, asset }; file.current?.click()
  }
  async function imageSelected(selected?: File) {
    if (!selected || !board) return
    try {
      const { kind, asset: existing } = assetMode.current
      const asset = await importMapImage(selected, existing)
      if (kind === 'relink') {
        const old = imageCache.current.get(asset.id)
        if (old) void old.then(image => image?.close())
        imageCache.current.delete(asset.id); setImageRevision(n => n + 1); notify('Image relinked.'); return
      }
      if (kind === 'background') await save({ ...board, backgroundAssetId: asset.id }, asset)
      else { await execute({ type: 'put_map_asset', asset }); setTool('icon'); setValue(asset.id) }
    } catch (e) { notify(e instanceof Error ? e.message : 'Image import failed', 'error') }
    finally { if (file.current) file.current.value = '' }
  }
  if (!active) return <><PageHeading title="Tactical Map" description="Edit local maps." /><Panel><EmptyState icon={MapIcon} title="Select a project" description="Open a project in File Manager." /></Panel></>
  const project = active
  const tools: MapTool[] = ['select','pan','line','arrow','rect','ellipse','draw','text','player','team','icon']
  const currentHistory = board ? history(board.id) : null
  const missingImages = (project.mapAssets ?? []).filter(a => needed.split(',').includes(a.id) && !images.has(a.id))
  return <>
    <PageHeading eyebrow="PLANNING" title="Tactical Map" description="Canvas-based maps, layers and versioned configurations." actions={<Button variant="primary" icon={Plus} onClick={() => setForm({ kind: 'create' })}>Create map</Button>} />
    <Panel><div className="panel-heading"><h2>Map library</h2></div>
      <p className="data-caption">Map images stay in this browser. Project JSON contains image references. Relink images after moving a project to another device.</p>
      <div className="roster-toolbar">
      <select aria-label="Current map" value={board?.id ?? ''} onChange={e => { setBoardId(e.target.value); setLayerId(''); setSelection([]); setTool('select') }}>
        <option value="" disabled>Select map</option>{project.boards.filter(b => !b.isTemplate).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      {(project.boards ?? []).filter(b => b.isTemplate).map(b => <Button key={b.id} onClick={() => setForm({ kind: 'copy', board: { ...b, isTemplate: false } })}>Use {b.name}</Button>)}
    </div></Panel>
    {board && <div ref={viewport} className="map-editor">
      <div className="roster-toolbar">
        <Button onClick={() => setForm({ kind: 'edit', board })}>Settings</Button>
        <Button onClick={() => setForm({ kind: 'copy', board })}>Duplicate map</Button>
        <Button onClick={() => setForm({ kind: 'template', board })}>Save template</Button>
        <Button onClick={() => setDialog('version')}>Save version</Button>
        <Button onClick={() => setDialog('phase')}>Phase configuration</Button>
        <Button onClick={() => { setCompareId(''); setDialog('compare') }}>Compare maps</Button>
        <Button disabled={needed.split(',').filter(Boolean).some(id => !images.has(id))} onClick={() => { void exportMapPng(board, images, labelsFor(project)).catch((e: unknown) => notify(String(e), 'error')) }}>Export PNG</Button>
        <Button onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void viewport.current?.requestFullscreen().catch(() => notify('Fullscreen unavailable', 'error')) }}>Fullscreen</Button>
      </div>
      <div className="roster-toolbar">
        {tools.map(t => <Button key={t} variant={tool === t ? 'primary' : 'secondary'} onClick={() => { setTool(t); setValue('') }}>{t}</Button>)}
        {tool === 'text' && <input aria-label="Annotation text" placeholder="Text to place" value={value} maxLength={256} onChange={e => setValue(e.target.value)} />}
        {(tool === 'player' || tool === 'team' || tool === 'icon') && <select aria-label="Marker library" value={value} onChange={e => setValue(e.target.value)}>
          <option value="">Choose {tool}</option>{(tool === 'player' ? project.players.filter(p => !p.removed).map(p => ({ id: p.id, name: p.displayName })) :
            tool === 'team' ? project.teams : project.mapAssets ?? []).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      </div>
      <div className="roster-toolbar">
        <Button disabled={busy || !currentHistory?.peekUndo()} onClick={() => void undo()}>Undo</Button><Button disabled={busy || !currentHistory?.peekRedo()} onClick={() => void undo(true)}>Redo</Button>
        <Button disabled={!selection.length} onClick={copy}>Copy</Button><Button onClick={() => void paste()}>Paste</Button>
        <Button disabled={!selection.length} onClick={() => void paste(selectedElements())}>Duplicate</Button>
        <Button disabled={!selection.length} onClick={remove}>Delete</Button>
        <Button disabled={!selection.length} onClick={rotate}>Rotate 15°</Button>
        <Button disabled={!selection.length} onClick={() => transform({ ...identity, a: 1.1, d: 1.1 })}>Resize +</Button>
        <Button disabled={!selection.length} onClick={() => transform({ ...identity, a: .9, d: .9 })}>Resize −</Button>
        <Button disabled={selection.length < 2} onClick={() => setGroup(false)}>Group</Button><Button disabled={!selection.length} onClick={() => setGroup(true)}>Ungroup</Button>
        <Button disabled={!selection.length} onClick={() => replaceElements(e => ({ ...e, locked: true }))}>Lock objects</Button>
      </div>
      <div className={busy ? 'map-busy' : ''}><MapCanvas key={board.id} board={board} project={project} images={images} tool={tool} value={value} layerId={layer?.id ?? ''}
        selection={selection} select={setSelection} commit={b => { void save(b) }} error={m => notify(m, 'error')} /></div>
      <div className="roster-toolbar">
        <Button onClick={() => chooseFile('background')}>Import background</Button><Button onClick={() => chooseFile('icon')}>Import icon</Button>
        <select aria-label="Background image" value={board.backgroundAssetId ?? ''} onChange={e => void save({ ...board, backgroundAssetId: e.target.value || null })}>
          <option value="">No background</option>{(project.mapAssets ?? []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </div>
      {missingImages.map(a => <p className="data-warning" key={a.id}>Image unavailable locally · {a.name} <Button onClick={() => chooseFile('relink', a)}>Relink</Button></p>)}
      {needed.split(',').filter(id => id && !(project.mapAssets ?? []).some(a => a.id === id)).map(id =>
        <p className="data-warning" key={id}>Image metadata is missing for reference {id}. Remove or replace the reference before exporting.</p>)}
      <LayerPanel board={board} layerId={layer?.id ?? ''} setLayer={setLayerId} selection={selection} select={setSelection} save={save} />
      {(project.mapVersions ?? []).filter(v => v.boardId === board.id).map(v => <div className="library-row recovery-row" key={v.id}>
        <span className="row-main">{v.name} · {v.createdAt.slice(0, 10)}</span>
        <Button onClick={() => setForm({ kind: 'copy', board: v.board })}>Restore as copy</Button>
        <Button onClick={() => { if (window.confirm('Remove this version?')) void execute({ type: 'remove_map_version', id: v.id }).catch((e: unknown) => notify(String(e), 'error')) }}>Remove</Button>
      </div>)}
    </div>}
    <input ref={file} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Import map image" onChange={e => void imageSelected(e.target.files?.[0])} />
    {form && <MapForm kind={form.kind} board={form.board} close={() => setForm(null)} saved={b => {
      if (!b.isTemplate) { setBoardId(b.id); setLayerId(''); setSelection([]) }
    }} />}
    {dialog === 'version' && board && <Modal title="Save map version" onClose={() => setDialog(null)}>
      <AsyncForm submitLabel="Save version" onClose={() => setDialog(null)} onSubmit={async data => {
        await execute({ type: 'save_map_version', id: newId(), boardId: board.id, name: String(data.get('name')).trim() })
      }}><Field label="Version name"><input name="name" required maxLength={256} /></Field></AsyncForm></Modal>}
    {dialog === 'phase' && board && <PhaseLink board={board} close={() => setDialog(null)} />}
    {dialog === 'compare' && board && <Modal title="Compare maps" onClose={() => setDialog(null)}>
      <Field label="Comparison map or version"><select value={compareId} onChange={e => setCompareId(e.target.value)}><option value="">Choose comparison</option>
        {project.boards.filter(b => b.id !== board.id).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        {(project.mapVersions ?? []).map(v => <option key={v.id} value={v.id}>{v.board.name} · {v.name}</option>)}</select></Field>
      <p>{board.name}</p><Preview board={board} project={project} images={images} />
      {compareBoard && <><p>{compareBoard.name}</p><Preview board={compareBoard} project={project} images={images} /></>}
      <Button onClick={() => setDialog(null)}>Close</Button></Modal>}
  </>
}
