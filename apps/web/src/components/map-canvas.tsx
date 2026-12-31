import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Board, Element, Point, Project } from '../lib/models'
import { newId } from '../lib/projects'
import { around, boundsOf, hitElement, identity, multiply, rotation, selectionHandles, snapPoint, unionBounds, type Bounds } from '../lib/map/geometry'
import { createScene, labelsFor, renderBoard, renderOverlay } from '../lib/map/render'
import { Button } from './ui'

export type MapTool = 'select' | 'pan' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'draw' | 'text' | 'player' | 'team' | 'icon'
type View = { scale: number; x: number; y: number }
type Gesture = { type: 'pan' | 'move' | 'resize' | 'rotate' | 'marquee' | 'draw'; start: Point; screen: Point; view: View
  elements: Element[]; baseSelection: string[]; points: Point[]; preview?: Element; bounds?: Bounds }
export function MapCanvas({ board, project, images, tool, value, layerId, selection, select, commit, error }: {
  board: Board; project: Project; images: Map<string, ImageBitmap>; tool: MapTool; value: string; layerId: string
  selection: string[]; select: (ids: string[]) => void; commit: (board: Board) => void; error: (message: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const cache = useRef<{ canvas: HTMLCanvasElement; keys: unknown[] } | null>(null)
  const latestOverrides = useRef(new Map<string, Element>())
  const [size, setSize] = useState({ width: 800, height: 480 })
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 })
  const [preview, setPreview] = useState<Element>()
  const [overrides, setOverrides] = useState(new Map<string, Element>())
  const [marquee, setMarquee] = useState<Bounds>()
  const scene = useMemo(() => createScene(board), [board])
  const labels = useMemo(() => labelsFor(project), [project])
  const selected = useMemo(() => new Set(selection), [selection])
  const selectedItems = useMemo(() => board.layers.filter(l => l.visible && !l.locked)
    .flatMap(l => l.elements.filter(e => selected.has(e.id) && !e.locked)), [board, selected])
  const fit = () => {
    const scale = Math.max(.0001, Math.min((size.width-24)/board.width, (size.height-24)/board.height))
    setView({ scale, x: (size.width-board.width*scale)/2, y: (size.height-board.height*scale)/2 })
  }
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect
      if (rect && rect.width > 0 && rect.height > 0) setSize({ width: rect.width, height: rect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  // Resize and switching maps fit the board. Editing objects leaves the viewport unchanged.
  useEffect(() => { fit() }, [size.width, size.height, board.id, board.width, board.height]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const frame = requestAnimationFrame(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.round(size.width*dpr), height = Math.round(size.height*dpr)
      if (el.width !== width || el.height !== height) { el.width = width; el.height = height }
      const ctx = el.getContext('2d')
      if (!ctx) return
      const visible = { left: -view.x/view.scale/board.width, top: -view.y/view.scale/board.height,
        right: (size.width-view.x)/view.scale/board.width, bottom: (size.height-view.y)/view.scale/board.height }
      const excludedKey = [...overrides.keys()].sort().join(',')
      const keys = [board, scene, images, labels, selected, view, size, dpr, excludedKey]
      if (!cache.current || keys.some((key, i) => key !== cache.current?.keys[i])) {
        const layer = document.createElement('canvas'); layer.width = width; layer.height = height
        const base = layer.getContext('2d')
        if (!base) return
        base.setTransform(dpr,0,0,dpr,0,0); base.fillStyle = '#101218'; base.fillRect(0,0,size.width,size.height)
        base.setTransform(dpr*view.scale,0,0,dpr*view.scale,dpr*view.x,dpr*view.y)
        renderBoard(base, board, scene, images, labels, visible, selected, new Set(overrides.keys()))
        cache.current = { canvas: layer, keys }
      }
      ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(cache.current.canvas, 0, 0)
      ctx.setTransform(dpr*view.scale,0,0,dpr*view.scale,dpr*view.x,dpr*view.y)
      renderOverlay(ctx, board, images, labels, selected, overrides, preview)
      if (selectedItems.length && tool === 'select') {
        const b = unionBounds(selectedItems.map(e => overrides.get(e.id) ?? e))
        const handles = selectionHandles(b, board.width, board.height, view.scale)
        ctx.save(); ctx.strokeStyle = '#86b8ff'; ctx.fillStyle = '#171b25'; ctx.lineWidth = 1.5/view.scale
        ctx.beginPath(); ctx.moveTo(handles.top.x*board.width, handles.top.y*board.height)
        ctx.lineTo(handles.rotate.x*board.width, handles.rotate.y*board.height); ctx.stroke()
        for (const p of [handles.resize, handles.rotate]) {
          ctx.beginPath(); ctx.arc(p.x*board.width, p.y*board.height, 5/view.scale, 0, Math.PI*2); ctx.fill(); ctx.stroke()
        }
        ctx.restore()
      }
      if (marquee) {
        ctx.strokeStyle = '#8ab9ff'; ctx.lineWidth = 1/view.scale
        ctx.strokeRect(marquee.left*board.width, marquee.top*board.height,
          (marquee.right-marquee.left)*board.width, (marquee.bottom-marquee.top)*board.height)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [board, scene, images, labels, selected, selectedItems, tool, overrides, preview, marquee, view, size])
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = el.getBoundingClientRect(), x = event.clientX-rect.left, y = event.clientY-rect.top
      setView(v => {
        const scale = Math.max(.0001, Math.min(8, v.scale*Math.exp(-event.deltaY*.0015)))
        return { scale, x: x-(x-v.x)*scale/v.scale, y: y-(y-v.y)*scale/v.scale }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  function screen(e: PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX-rect.left, y: e.clientY-rect.top }
  }
  function world(p: Point, clamp = false): Point {
    const q = { x: (p.x-view.x)/view.scale/board.width, y: (p.y-view.y)/view.scale/board.height }
    if (!clamp) return q
    const bounded = { x: Math.max(0, Math.min(1,q.x)), y: Math.max(0,Math.min(1,q.y)) }
    return board.settings?.snap ? snapPoint(bounded, board.settings.gridSize) : bounded
  }
  function allElements() { return board.layers.flatMap(l => l.elements) }
  function update(replacements: Map<string, Element>) {
    commit({ ...board, layers: board.layers.map(l => ({ ...l, elements: l.elements.map(e => replacements.get(e.id) ?? e) })) })
  }
  function make(tool: MapTool, start: Point, end: Point, points: Point[]): Element | undefined {
    const id = newId()
    if (tool === 'line' || tool === 'rect' || tool === 'ellipse') return { id, type: 'shape', shape: tool === 'rect' ? 'rectangle' : tool === 'ellipse' ? 'ellipse' : 'line', start, end }
    if (tool === 'arrow') return { id, type: 'arrow', start, end }
    if (tool === 'draw' && points.length > 1) return { id, type: 'stroke', points, width: .003 }
    if (tool === 'text' && value.trim()) return { id, type: 'text', text: value.trim().slice(0,256), position: start }
    if (tool === 'player' && value) return { id, type: 'marker', playerId: value, position: start }
    if (tool === 'team' && value) return { id, type: 'team_marker', teamId: value, position: start }
    if (tool === 'icon' && value) return { id, type: 'icon', assetId: value, position: start }
    return undefined
  }
  function insert(element: Element) {
    const layer = board.layers.find(l => l.id === layerId)
    if (!layer || layer.locked || !layer.visible) { error('Select a visible, unlocked layer first.'); return }
    commit({ ...board, layers: board.layers.map(l => l.id === layerId ? { ...l, elements: [...l.elements, element] } : l) })
    select([element.id])
  }
  function down(e: PointerEvent<HTMLCanvasElement>) {
    const s = screen(e), p = world(s), start = world(s, true)
    e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'pan' || e.button === 1) { gesture.current = { type: 'pan', start, screen: s, view, elements: [], baseSelection: [], points: [] }; return }
    if (tool === 'select') {
      if (selectedItems.length) {
        const bounds = unionBounds(selectedItems), handles = selectionHandles(bounds, board.width, board.height, view.scale)
        const near = (q: Point) => Math.hypot((p.x-q.x)*board.width*view.scale, (p.y-q.y)*board.height*view.scale) <= 10
        const type = near(handles.rotate) ? 'rotate' : near(handles.resize) ? 'resize' : null
        if (type) {
          gesture.current = { type, start: p, screen: s, view, elements: selectedItems, baseSelection: selection, points: [], bounds }
          return
        }
      }
      const tol = 7/view.scale/Math.min(board.width,board.height)
      const hits = scene.index.query({ left: p.x-tol, top: p.y-tol, right: p.x+tol, bottom: p.y+tol })
        .filter(x => scene.editable.has(x.id) && hitElement(x, p, tol)).sort((a,b) => (scene.order.get(b.id) ?? 0)-(scene.order.get(a.id) ?? 0))
      const hit = hits[0]
      if (!hit) {
        const base = e.shiftKey ? selection : []
        select(base); gesture.current = { type: 'marquee', start: p, screen: s, view, elements: [], baseSelection: base, points: [] }; return
      }
      const group = hit.groupId ? allElements().filter(x => x.groupId === hit.groupId && scene.editable.has(x.id)).map(x => x.id) : [hit.id]
      const next = e.shiftKey ? [...new Set([...selection, ...group])] : selection.includes(hit.id) ? selection : group
      select(next)
      const elements = allElements().filter(x => next.includes(x.id) && scene.editable.has(x.id))
      gesture.current = { type: 'move', start: p, screen: s, view, elements, baseSelection: next, points: [] }
      return
    }
    if (!board.layers.some(l => l.id === layerId && !l.locked && l.visible)) { error('Select a visible, unlocked layer first.'); return }
    if (['text','player','team','icon'].includes(tool)) {
      const element = make(tool, start, start, [])
      if (element) insert(element); else error('Choose a marker, icon or text first.')
      return
    }
    gesture.current = { type: 'draw', start, screen: s, view, elements: [], baseSelection: [], points: [start] }
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current
    if (!g) return
    const s = screen(e), p = world(s), bounded = world(s, true)
    if (g.type === 'pan') { setView({ ...g.view, x: g.view.x+s.x-g.screen.x, y: g.view.y+s.y-g.screen.y }); return }
    if (g.type === 'marquee') { setMarquee(boundsOf([g.start,p])); return }
    if ((g.type === 'resize' || g.type === 'rotate') && g.bounds) {
      const b = g.bounds, center = { x: (b.left+b.right)/2, y: (b.top+b.bottom)/2 }
      let matrix
      if (g.type === 'resize') {
        const sx = Math.max(.1, Math.min(10, (p.x-b.left)/Math.max(1e-6,b.right-b.left)))
        const sy = Math.max(.1, Math.min(10, (p.y-b.top)/Math.max(1e-6,b.bottom-b.top)))
        matrix = around({ x: b.left, y: b.top }, { ...identity, a: sx, d: sy })
      } else {
        const angle = (q: Point) => Math.atan2((q.y-center.y)*board.height, (q.x-center.x)*board.width)
        matrix = around(center, rotation(angle(p)-angle(g.start), board.width, board.height))
      }
      const next = new Map(g.elements.map(el => [el.id, { ...el, transform: multiply(matrix, el.transform ?? identity) }]))
      latestOverrides.current = next; setOverrides(next); return
    }
    if (g.type === 'move') {
      let dx = p.x-g.start.x, dy = p.y-g.start.y
      if (board.settings?.snap) { const snapped = snapPoint({ x: g.start.x+dx, y: g.start.y+dy }, board.settings.gridSize); dx = snapped.x-g.start.x; dy = snapped.y-g.start.y }
      const next = new Map(g.elements.map(el => [el.id, { ...el, transform: multiply({ ...identity, e: dx, f: dy }, el.transform ?? identity) }]))
      latestOverrides.current = next; setOverrides(next); return
    }
    if (tool === 'draw' && g.points.length < 10000) {
      const last = g.points.at(-1)
      if (!last || Math.hypot(last.x-bounded.x,last.y-bounded.y) > .001) g.points.push(bounded)
    }
    g.preview = make(tool, g.start, bounded, [...g.points])
    setPreview(g.preview)
  }
  function up(e: PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current
    gesture.current = null
    if (!g) return
    if (['move','resize','rotate'].includes(g.type) && latestOverrides.current.size) update(latestOverrides.current)
    if (g.type === 'marquee') {
      const b = boundsOf([g.start, world(screen(e))])
      const hits = scene.index.query(b).filter(x => scene.editable.has(x.id)).map(x => x.id)
      select(Array.from(new Set([...g.baseSelection, ...hits])))
    }
    if (g.type === 'draw' && g.preview) insert(g.preview)
    latestOverrides.current = new Map(); setOverrides(new Map()); setPreview(undefined); setMarquee(undefined)
  }
  function cancel() { gesture.current = null; latestOverrides.current = new Map(); setOverrides(new Map()); setPreview(undefined); setMarquee(undefined) }
  return <div className="map-viewport">
    <canvas ref={canvas} tabIndex={0} aria-label="Tactical map canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} />
    <div className="map-view-controls"><Button onClick={fit}>Fit</Button><Button onClick={() => setView(v => ({ ...v, scale: Math.max(.0001,v.scale/1.25) }))}>−</Button>
      <span>{Math.round(view.scale*100)}%</span><Button onClick={() => setView(v => ({ ...v, scale: Math.min(8,v.scale*1.25) }))}>+</Button></div>
  </div>
}
