import type { Affine, Board, Element, Point } from '../models'

export interface Bounds { left: number; top: number; right: number; bottom: number }
export const identity: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
export function transformPoint(p: Point, t: Affine): Point {
  return { x: t.a * p.x + t.c * p.y + t.e, y: t.b * p.x + t.d * p.y + t.f }
}
export function multiply(a: Affine, b: Affine): Affine {
  return { a: a.a*b.a+a.c*b.b, b: a.b*b.a+a.d*b.b, c: a.a*b.c+a.c*b.d, d: a.b*b.c+a.d*b.d,
    e: a.a*b.e+a.c*b.f+a.e, f: a.b*b.e+a.d*b.f+a.f }
}
export function inverse(t: Affine): Affine | null {
  const det = t.a*t.d-t.b*t.c
  if (!Number.isFinite(det) || Math.abs(det) < 1e-8) return null
  return { a: t.d/det, b: -t.b/det, c: -t.c/det, d: t.a/det,
    e: (t.c*t.f-t.d*t.e)/det, f: (t.b*t.e-t.a*t.f)/det }
}
export function around(center: Point, t: Affine): Affine {
  return multiply({ ...identity, e: center.x, f: center.y }, multiply(t, { ...identity, e: -center.x, f: -center.y }))
}
export function boundsOf(points: Point[]): Bounds {
  return points.reduce((b, p) => ({ left: Math.min(b.left, p.x), top: Math.min(b.top, p.y),
    right: Math.max(b.right, p.x), bottom: Math.max(b.bottom, p.y) }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity })
}
function corners(b: Bounds): Point[] {
  return [{ x: b.left, y: b.top }, { x: b.right, y: b.top }, { x: b.right, y: b.bottom }, { x: b.left, y: b.bottom }]
}
function localBounds(e: Element): Bounds {
  if ('position' in e) {
    const r = e.type === 'text' ? Math.max(.015, Math.min(.4, e.text.length * .009)) : .025
    return e.type === 'text' ? { left: e.position.x, top: e.position.y - .025, right: e.position.x + r, bottom: e.position.y + .005 } :
      { left: e.position.x-r, top: e.position.y-r, right: e.position.x+r, bottom: e.position.y+r }
  }
  if (e.type === 'stroke') {
    const b = boundsOf(e.points), r = e.width/2
    return { left: b.left-r, top: b.top-r, right: b.right+r, bottom: b.bottom+r }
  }
  return boundsOf([e.start, e.end])
}
export function elementBounds(e: Element): Bounds {
  const b = localBounds(e)
  return e.transform ? boundsOf(corners(b).map(p => transformPoint(p, e.transform!))) : b
}
export function unionBounds(items: Element[]): Bounds {
  return boundsOf(items.flatMap(e => corners(elementBounds(e))))
}
export function intersects(a: Bounds, b: Bounds) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top
}
function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x-a.x, dy = b.y-a.y, len = dx*dx+dy*dy
  const t = len ? Math.max(0, Math.min(1, ((p.x-a.x)*dx+(p.y-a.y)*dy)/len)) : 0
  return Math.hypot(p.x-a.x-t*dx, p.y-a.y-t*dy)
}
export function hitElement(e: Element, point: Point, tolerance: number): boolean {
  const inv = e.transform ? inverse(e.transform) : identity
  if (!inv) return false
  const p = transformPoint(point, inv)
  if ('position' in e) {
    if (e.type === 'text') { const b = localBounds(e); return intersects(b, { left: p.x-tolerance, right: p.x+tolerance, top: p.y-tolerance, bottom: p.y+tolerance }) }
    return Math.hypot(p.x-e.position.x, p.y-e.position.y) <= .025+tolerance
  }
  if (e.type === 'stroke') return e.points.some((q, i) => i > 0 && segmentDistance(p, e.points[i-1], q) <= tolerance+e.width/2)
  if (e.type === 'arrow' || (e.type === 'shape' && e.shape === 'line')) return segmentDistance(p, e.start, e.end) <= tolerance
  const b = localBounds(e)
  if (e.type === 'shape' && e.shape === 'ellipse') {
    const rx = (b.right-b.left)/2, ry = (b.bottom-b.top)/2
    if (!rx || !ry) return segmentDistance(p, e.start, e.end) <= tolerance
    return Math.hypot((p.x-(b.left+b.right)/2)/rx, (p.y-(b.top+b.bottom)/2)/ry) <= 1+tolerance/Math.min(rx, ry)
  }
  return intersects(b, { left: p.x-tolerance, right: p.x+tolerance, top: p.y-tolerance, bottom: p.y+tolerance })
}
export function editableElements(board: Board): Element[] {
  return board.layers.filter(l => l.visible && !l.locked).flatMap(l => l.elements.filter(e => !e.locked))
}
/** Fixed spatial buckets keep pointer queries independent of total object count in typical maps. */
export class SpatialIndex {
  private buckets = new Map<string, Element[]>()
  private large: Element[] = []
  constructor(elements: Element[]) {
    for (const element of elements) {
      const b = elementBounds(element)
      const x0 = Math.floor(b.left*32), x1 = Math.floor(b.right*32), y0 = Math.floor(b.top*32), y1 = Math.floor(b.bottom*32)
      if ((x1-x0+1)*(y1-y0+1) > 64 || !Number.isFinite(x0)) { this.large.push(element); continue }
      for (let x=x0; x<=x1; x++) for (let y=y0; y<=y1; y++) {
        const key = x + ',' + y
        const bucket = this.buckets.get(key) ?? []
        bucket.push(element); this.buckets.set(key, bucket)
      }
    }
  }
  query(bounds: Bounds): Element[] {
    const x0 = Math.max(-32, Math.floor(bounds.left*32)), x1 = Math.min(64, Math.floor(bounds.right*32))
    const y0 = Math.max(-32, Math.floor(bounds.top*32)), y1 = Math.min(64, Math.floor(bounds.bottom*32))
    const found = new Map(this.large.map(e => [e.id, e]))
    for (let x=x0; x<=x1; x++) for (let y=y0; y<=y1; y++) for (const e of this.buckets.get(x + ',' + y) ?? []) found.set(e.id, e)
    return [...found.values()].filter(e => intersects(elementBounds(e), bounds))
  }
}
export function snapPoint(p: Point, grid: number): Point {
  return { x: Math.max(0, Math.min(1, Math.round(p.x/grid)*grid)), y: Math.max(0, Math.min(1, Math.round(p.y/grid)*grid)) }
}
/** Handle positions in normalized coordinates, with a screen-space rotation offset. */
export function selectionHandles(b: Bounds, width: number, height: number, scale: number) {
  return { resize: { x: b.right, y: b.bottom },
    rotate: { x: (b.left+b.right)/2, y: b.top-24/(height*scale) },
    top: { x: (b.left+b.right)/2, y: b.top }, width, height }
}
/** Rotation in pixel space, expressed as a normalized-coordinate matrix. */
export function rotation(angle: number, width: number, height: number): Affine {
  const c = Math.cos(angle), s = Math.sin(angle)
  return { a: c, b: s*width/height, c: -s*height/width, d: c, e: 0, f: 0 }
}
