import { describe, expect, it } from 'vitest'
import type { Board, Element } from '../src/lib/models'
import { around, elementBounds, hitElement, identity, inverse, multiply, rotation, selectionHandles, snapPoint, SpatialIndex, transformPoint } from '../src/lib/map/geometry'
import { cloneBoard, MapHistory } from '../src/lib/map/history'
import { createScene } from '../src/lib/map/render'

const rect: Element = { id: 'rect', type: 'shape', shape: 'rectangle', start: { x: .1, y: .2 }, end: { x: .3, y: .4 } }
const board = (): Board => ({
  id: 'board', name: 'Test map', width: 1000, height: 600, backgroundAssetId: null,
  layers: [{ id: 'layer', name: 'Layer', visible: true, locked: false, elements: [structuredClone(rect)] }],
  groups: [],
})
describe('map geometry', () => {
  it('composes and inverts affine transformations around a pivot', () => {
    const t = around({ x: .5, y: .5 }, { a: 0, b: 1, c: -1, d: 0, e: 0, f: 0 })
    const p = transformPoint({ x: .7, y: .5 }, t)
    expect(p.x).toBeCloseTo(.5); expect(p.y).toBeCloseTo(.7)
    const inv = inverse(t)
    expect(inv).not.toBeNull()
    if (inv) {
      const original = transformPoint(p, inv)
      expect(original.x).toBeCloseTo(.7); expect(original.y).toBeCloseTo(.5)
      const unit = multiply(t, inv)
      expect(unit.a).toBeCloseTo(1); expect(unit.e).toBeCloseTo(0)
    }
    expect(inverse({ ...identity, a: 0 })).toBeNull()
  })
  it('hits transformed shapes, lines, strokes and linked markers', () => {
    const moved = { ...rect, transform: { ...identity, e: .4 } }
    expect(hitElement(moved, { x: .6, y: .3 }, 0)).toBe(true)
    expect(hitElement(moved, { x: .2, y: .3 }, 0)).toBe(false)
    expect(elementBounds(moved).left).toBeCloseTo(.5)
    expect(hitElement({ id: 'a', type: 'arrow', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }, { x: .5, y: .5 }, .01)).toBe(true)
    expect(hitElement({ id: 's', type: 'stroke', width: .01, points: [{ x: 0, y: 0 }, { x: .5, y: 0 }] }, { x: .2, y: .004 }, 0)).toBe(true)
    expect(hitElement({ id: 'm', type: 'marker', playerId: 'p', position: { x: .5, y: .5 } }, { x: .51, y: .5 }, 0)).toBe(true)
    expect(snapPoint({ x: .123, y: 1.2 }, .05)).toEqual({ x: .1, y: 1 })
  })
  it('queries only intersecting objects and excludes hidden or locked editing targets', () => {
    const b = board()
    b.layers.push({ id: 'hidden', name: 'Hidden', visible: false, locked: false, elements: [{ ...rect, id: 'hidden-rect' }] })
    b.layers.push({ id: 'locked', name: 'Locked', visible: true, locked: true, elements: [{ ...rect, id: 'locked-rect' }] })
    const scene = createScene(b)
    expect(scene.editable.has('rect')).toBe(true)
    expect(scene.editable.has('locked-rect')).toBe(false)
    expect(scene.index.query({ left: .15, top: .25, right: .2, bottom: .3 }).map(e => e.id).sort()).toEqual(['locked-rect', 'rect'])
    const index = new SpatialIndex([rect, { ...rect, id: 'far', transform: { ...identity, e: .6 } }])
    expect(index.query({ left: .1, top: .2, right: .3, bottom: .4 }).map(e => e.id)).toEqual(['rect'])
  })
  it('rotates in pixel space on non-square maps and positions handles at screen distance', () => {
    const p = transformPoint({ x: .1, y: 0 }, rotation(Math.PI/2, 2000, 1000))
    expect(p.x).toBeCloseTo(0); expect(p.y).toBeCloseTo(.2)
    const handles = selectionHandles({ left: .2, top: .3, right: .6, bottom: .7 }, 2000, 1000, .5)
    expect(handles.rotate.y).toBeCloseTo(.252)
    expect(handles.resize).toEqual({ x: .6, y: .7 })
  })
})
describe('map history and copies', () => {
  it('bounds undo, invalidates redo on a new edit, and isolates snapshots', () => {
    const h = new MapHistory(2), b = board()
    h.record(b); b.name = 'second'; h.record(b); b.name = 'third'; h.record(b)
    expect(h.peekUndo()?.name).toBe('third')
    h.didUndo({ ...b, name: 'fourth' })
    expect(h.peekRedo()?.name).toBe('fourth')
    h.record(b); expect(h.peekRedo()).toBeNull()
  })
  it('remaps copied object and group IDs while retaining linked player IDs', () => {
    const b = board()
    b.groups = [{ id: 'g', name: 'Group' }]
    b.layers[0]!.elements = [{ id: 'marker', type: 'marker', playerId: 'p', groupId: 'g', position: { x: .5, y: .5 } }]
    const copy = cloneBoard(b, 'Template', true)
    expect(copy.id).not.toBe(b.id); expect(copy.isTemplate).toBe(true)
    expect(copy.layers[0]?.elements[0]?.id).not.toBe('marker')
    expect(copy.layers[0]?.elements[0]?.groupId).toBe(copy.groups?.[0]?.id)
    expect(copy.layers[0]?.elements[0]).toMatchObject({ type: 'marker', playerId: 'p' })
  })
  it('keeps the latest undo when the estimated memory budget is exceeded', () => {
    const h = new MapHistory(20, 1)
    h.record(board()); h.record({ ...board(), name: 'Latest' })
    expect(h.peekUndo()?.name).toBe('Latest')
    h.didUndo(board())
    expect(h.peekUndo()).toBeNull()
  })
})
