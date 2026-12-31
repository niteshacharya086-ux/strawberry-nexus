import type { Board } from '../models'
import { newId } from '../projects'

/** Bounded editor history. Advance it only after the corresponding save succeeds. */
export class MapHistory {
  private past: { board: Board; bytes: number }[] = []
  private future: { board: Board; bytes: number }[] = []
  constructor(private limit = 50, private budget = 32 * 1024 * 1024) {}
  private push(stack: { board: Board; bytes: number }[], board: Board) {
    const bytes = JSON.stringify(board).length * 2
    stack.push({ board: structuredClone(board), bytes })
    let total = stack.reduce((n, item) => n + item.bytes, 0)
    // Keep at least the most recent edit, even when one board exceeds the budget.
    while (stack.length > 1 && (stack.length > this.limit || total > this.budget)) {
      total -= stack.shift()?.bytes ?? 0
    }
  }
  record(previous: Board) {
    if (this.limit <= 0) return
    this.push(this.past, previous)
    this.future = []
  }
  peekUndo() { return this.past.at(-1)?.board ?? null }
  peekRedo() { return this.future.at(-1)?.board ?? null }
  didUndo(current: Board) { if (this.past.pop()) this.push(this.future, current) }
  didRedo(current: Board) { if (this.future.pop()) this.push(this.past, current) }
  clear() { this.past = []; this.future = [] }
}
/** Clone canvas IDs while retaining links to project players, teams and images. */
export function cloneBoard(source: Board, name: string, isTemplate = false): Board {
  const board = structuredClone(source)
  const groups = new Map((board.groups ?? []).map(g => [g.id, newId()]))
  board.id = newId(); board.name = name; board.isTemplate = isTemplate
  board.groups = (board.groups ?? []).map(g => ({ ...g, id: groups.get(g.id) ?? g.id }))
  board.layers = board.layers.map(l => ({ ...l, id: newId(), elements: l.elements.map(e => ({
    ...e, id: newId(), groupId: e.groupId ? groups.get(e.groupId) ?? null : null,
  })) }))
  return board
}
