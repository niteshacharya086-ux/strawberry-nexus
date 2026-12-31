import { useState } from 'react'
import type { Board } from '../lib/models'
import { newId } from '../lib/projects'
import { AsyncForm, Button, Field, Modal, Panel } from './ui'

export function LayerPanel({ board, layerId, setLayer, selection, select, save }: {
  board: Board; layerId: string; setLayer: (id: string) => void
  selection: string[]; select: (ids: string[]) => void; save: (board: Board) => Promise<boolean>
}) {
  const [adding, setAdding] = useState(false)
  const [page, setPage] = useState(0)
  const layer = board.layers.find(l => l.id === layerId)
  const pages = Math.max(1, Math.ceil((layer?.elements.length ?? 0) / 30))
  const current = Math.min(page, pages - 1)
  function change(id: string, fn: (l: Board['layers'][number]) => Board['layers'][number]) {
    const layers = board.layers.map(l => l.id === id ? fn(l) : l)
    void save({ ...board, layers }).then(ok => {
      const changed = layers.find(l => l.id === id)
      if (ok && changed && (changed.locked || !changed.visible)) select([])
    })
  }
  function reorder(id: string, delta: number) {
    const layers = [...board.layers], index = layers.findIndex(l => l.id === id), to = index + delta
    if (index < 0 || to < 0 || to >= layers.length) return
    const [item] = layers.splice(index, 1)
    if (item) { layers.splice(to, 0, item); void save({ ...board, layers }) }
  }
  return <Panel>
    <div className="panel-heading"><h2>Layers and objects</h2><Button onClick={() => setAdding(true)}>Add layer</Button></div>
    {[...board.layers].reverse().map(l => {
      const index = board.layers.findIndex(x => x.id === l.id)
      return <div className="library-row recovery-row" key={l.id}>
        <Button variant={l.id === layerId ? 'primary' : 'secondary'} onClick={() => { setLayer(l.id); setPage(0); select([]) }}>{l.name}</Button>
        <span className="row-main">{l.elements.length} objects</span>
        <Button onClick={() => change(l.id, x => ({ ...x, visible: !x.visible }))}>{l.visible ? 'Hide' : 'Show'}</Button>
        <Button onClick={() => change(l.id, x => ({ ...x, locked: !x.locked }))}>{l.locked ? 'Unlock' : 'Lock'}</Button>
        <Button disabled={index === board.layers.length - 1} onClick={() => reorder(l.id, 1)}>Up</Button>
        <Button disabled={index === 0} onClick={() => reorder(l.id, -1)}>Down</Button>
        <Button disabled={l.locked || l.elements.some(e => e.locked) || board.layers.length <= 1} onClick={() => {
          if (window.confirm('Remove this layer and its objects?')) {
            void save({ ...board, layers: board.layers.filter(x => x.id !== l.id) })
            if (layerId === l.id) { setLayer(board.layers.find(x => x.id !== l.id)?.id ?? ''); select([]) }
          }
        }}>Remove</Button>
      </div>
    })}
    {layer && <>
      <div className="roster-toolbar"><strong>{layer.name} objects</strong><span>{current + 1} / {pages}</span>
        <Button disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
        <Button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Next</Button></div>
      {layer.elements.slice(current * 30, (current + 1) * 30).map((e, index) => <div className="library-row recovery-row" key={e.id}>
        <Button disabled={layer.locked || !layer.visible || !!e.locked} variant={selection.includes(e.id) ? 'primary' : 'secondary'}
          onClick={() => select([e.id])}>{e.type} {current * 30 + index + 1}</Button>
        <Button disabled={layer.locked} onClick={() => change(layer.id, l => ({ ...l, elements: l.elements.map(x => x.id === e.id ? { ...x, locked: !x.locked } : x) }))}>
          {e.locked ? 'Unlock object' : 'Lock object'}</Button>
      </div>)}
    </>}
    {adding && <Modal title="Add layer" onClose={() => setAdding(false)}>
      <AsyncForm submitLabel="Add layer" onClose={() => setAdding(false)} onSubmit={async data => {
        const name = String(data.get('name')).trim(), id = newId()
        if (!name) throw new Error('Layer name is required.')
        if (!await save({ ...board, layers: [...board.layers, { id, name, visible: true, locked: false, elements: [] }] })) throw new Error('Could not save layer.')
        setLayer(id); setPage(0)
      }}><Field label="Layer name"><input name="name" required maxLength={256} /></Field></AsyncForm>
    </Modal>}
  </Panel>
}
