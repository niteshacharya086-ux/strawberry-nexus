import type { Board, Element, Project } from '../models'
import { elementBounds, SpatialIndex, type Bounds } from './geometry'

export function createScene(board: Board) {
  const entries = board.layers.filter(l => l.visible).flatMap(l => l.elements.map(e => ({ element: e, editable: !l.locked && !e.locked })))
  const order = new Map(entries.map((x, i) => [x.element.id, i]))
  const editable = new Set(entries.filter(x => x.editable).map(x => x.element.id))
  return { index: new SpatialIndex(entries.map(x => x.element)), order, editable }
}
export type Scene = ReturnType<typeof createScene>
export function labelsFor(project: Project) {
  return { players: new Map(project.players.map(p => [p.id, p.displayName])), teams: new Map(project.teams.map(t => [t.id, t.name])) }
}
type Labels = ReturnType<typeof labelsFor>
function drawElement(ctx: CanvasRenderingContext2D, board: Board, e: Element, images: Map<string, ImageBitmap>, labels: Labels) {
  const w = board.width, h = board.height, unit = Math.min(w, h)
  ctx.save()
  if (e.transform) {
    const t = e.transform
    ctx.transform(t.a, t.b*h/w, t.c*w/h, t.d, t.e*w, t.f*h)
  }
  ctx.strokeStyle = '#ff8292'; ctx.fillStyle = '#ff8292'; ctx.lineWidth = Math.max(1, unit*.003)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  if ('position' in e) {
    const x = e.position.x*w, y = e.position.y*h
    if (e.type === 'text') {
      ctx.font = '600 ' + unit*.025 + 'px system-ui'; ctx.fillText(e.text, x, y)
    } else if (e.type === 'icon') {
      const image = images.get(e.assetId), size = unit*.05
      if (image) ctx.drawImage(image, x-size/2, y-size/2, size, size)
      else { ctx.strokeRect(x-size/2, y-size/2, size, size); ctx.fillText('?', x, y) }
    } else {
      const label = e.type === 'marker' ? labels.players.get(e.playerId) ?? 'Player' : labels.teams.get(e.teamId) ?? 'Team'
      ctx.fillStyle = e.type === 'marker' ? '#ff6278' : '#8f9eff'
      ctx.beginPath(); ctx.arc(x, y, unit*.015, 0, Math.PI*2); ctx.fill()
      ctx.fillStyle = '#f5f6fb'; ctx.font = '600 ' + unit*.021 + 'px system-ui'
      ctx.fillText(label, x+unit*.02, y+unit*.007)
    }
  } else if (e.type === 'stroke') {
    ctx.lineWidth = e.width*unit
    ctx.beginPath()
    e.points.forEach((p, i) => i ? ctx.lineTo(p.x*w, p.y*h) : ctx.moveTo(p.x*w, p.y*h))
    ctx.stroke()
  } else {
    const x = e.start.x*w, y = e.start.y*h, x2 = e.end.x*w, y2 = e.end.y*h
    ctx.beginPath()
    if (e.type === 'shape' && e.shape === 'rectangle') ctx.rect(x, y, x2-x, y2-y)
    else if (e.type === 'shape' && e.shape === 'ellipse') {
      ctx.ellipse((x+x2)/2, (y+y2)/2, Math.abs(x2-x)/2, Math.abs(y2-y)/2, 0, 0, Math.PI*2)
    } else {
      ctx.moveTo(x, y); ctx.lineTo(x2, y2)
      if (e.type === 'arrow') {
        const angle = Math.atan2(y2-y, x2-x), size = unit*.018
        ctx.moveTo(x2-size*Math.cos(angle-.5), y2-size*Math.sin(angle-.5)); ctx.lineTo(x2, y2)
        ctx.lineTo(x2-size*Math.cos(angle+.5), y2-size*Math.sin(angle+.5))
      }
    }
    ctx.stroke()
  }
  ctx.restore()
}
function drawSelection(ctx: CanvasRenderingContext2D, board: Board, e: Element) {
  const b = elementBounds(e), w = board.width, h = board.height
  ctx.save(); ctx.strokeStyle = '#86b8ff'; ctx.lineWidth = Math.max(1, Math.min(w,h)/800)
  ctx.setLineDash([ctx.lineWidth*4, ctx.lineWidth*3])
  ctx.strokeRect(b.left*w, b.top*h, (b.right-b.left)*w, (b.bottom-b.top)*h); ctx.restore()
}
/** Draw transient edits over a cached scene without redrawing the remaining objects. */
export function renderOverlay(ctx: CanvasRenderingContext2D, board: Board, images: Map<string, ImageBitmap>, labels: Labels,
  selected: Set<string>, overrides: Map<string, Element>, preview?: Element) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, board.width, board.height); ctx.clip()
  for (const e of overrides.values()) { drawElement(ctx, board, e, images, labels); if (selected.has(e.id)) drawSelection(ctx, board, e) }
  if (preview) drawElement(ctx, board, preview, images, labels)
  ctx.restore()
}
/** Draw in board pixel coordinates. The caller supplies the viewport transform. */
export function renderBoard(ctx: CanvasRenderingContext2D, board: Board, scene: Scene, images: Map<string, ImageBitmap>,
  labels: Labels, visible: Bounds, selected = new Set<string>(), excluded = new Set<string>()) {
  const w = board.width, h = board.height
  ctx.save()
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip()
  ctx.fillStyle = board.settings?.backgroundColor ?? '#171b25'; ctx.fillRect(0, 0, w, h)
  const background = board.backgroundAssetId && images.get(board.backgroundAssetId)
  if (background) ctx.drawImage(background, 0, 0, w, h)
  if (board.settings?.showGrid) {
    const step = board.settings.gridSize
    if (step > 0) {
      ctx.strokeStyle = '#a0aec044'; ctx.lineWidth = Math.max(1, Math.min(w,h)/1200); ctx.beginPath()
      for (let x = Math.max(0, Math.ceil(visible.left/step)*step); x <= Math.min(1,visible.right)+1e-9; x += step) {
        ctx.moveTo(x*w, Math.max(0,visible.top)*h); ctx.lineTo(x*w, Math.min(1,visible.bottom)*h)
      }
      for (let y = Math.max(0, Math.ceil(visible.top/step)*step); y <= Math.min(1,visible.bottom)+1e-9; y += step) {
        ctx.moveTo(Math.max(0,visible.left)*w, y*h); ctx.lineTo(Math.min(1,visible.right)*w, y*h)
      }
      ctx.stroke()
    }
  }
  const elements = new Map(scene.index.query(visible).filter(e => !excluded.has(e.id)).map(e => [e.id, e]))
  for (const e of [...elements.values()].sort((a,b) => (scene.order.get(a.id) ?? 0)-(scene.order.get(b.id) ?? 0))) {
    drawElement(ctx, board, e, images, labels)
    if (selected.has(e.id)) drawSelection(ctx, board, e)
  }
  ctx.restore()
}
export async function exportMapPng(board: Board, images: Map<string, ImageBitmap>, labels: Labels) {
  const scale = Math.min(1, 4096/Math.max(board.width, board.height), Math.sqrt(16_000_000/(board.width*board.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(board.width*scale)); canvas.height = Math.max(1, Math.round(board.height*scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  ctx.scale(scale, scale)
  renderBoard(ctx, board, createScene(board), images, labels, { left: 0, top: 0, right: 1, bottom: 1 })
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Image export failed.')), 'image/png'))
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = board.name + '.png'; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
