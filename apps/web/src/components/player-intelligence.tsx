import { useRef, useState } from 'react'
import { Download, Plus, Search, Upload, UserRound } from 'lucide-react'
import { AsyncForm, Button, EmptyState, Field, Modal, PageHeading, Panel } from './ui'
import { BuildEditor, ParticipationEditor, PlayerEditor } from './player-editors'
import { useWorkspace } from '../lib/workspace'
import { core } from '../lib/core'
import { downloadJson } from '../lib/projects'
import { exportPlayers, preparePlayers, readPlayers } from '../lib/player-transfer'
import type { Availability, Build, Player, Project } from '../lib/models'

type Editor = { kind: 'player'; player?: Player } | { kind: 'build'; player: Player; build?: Build } |
  { kind: 'participation'; player: Player } | { kind: 'tag' }
const sourceLabel = (p: Player) => p.source?.kind ?? 'unknown'

export function PlayerIntelligence() {
  const { active, execute, notify } = useWorkspace()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [availability, setAvailability] = useState('')
  const [sort, setSort] = useState('name')
  const [removed, setRemoved] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [profile, setProfile] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [compare, setCompare] = useState(false)
  const [transfer, setTransfer] = useState<Project | null>(null)
  const [includeHistory, setIncludeHistory] = useState(false)
  const [bulk, setBulk] = useState('available')
  const input = useRef<HTMLInputElement>(null)
  if (!active) return <><PageHeading title="Player Intelligence" description="Manage player profiles in a local project." />
    <Panel><EmptyState icon={UserRound} title="Select a project" description="Create or open a project from File Manager." /></Panel></>
  const project = active
  const player = project.players.find(p => p.id === profile)
  const roles = (ids: string[]) => ids.map(id => project.guild.roles.find(r => r.id === id)?.name ?? id).join(', ') || 'None'
  const filtered = project.players.filter(p => Boolean(p.removed) === removed &&
    (!role || p.roleIds.includes(role)) && (!availability || p.availability === availability) &&
    [p.displayName, ...(p.nicknames ?? []), p.playstyle ?? '', ...(p.tags ?? []), ...(p.weaponLabels ?? [])]
      .some(s => s.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => sort === 'availability' ? a.availability.localeCompare(b.availability) || a.displayName.localeCompare(b.displayName) :
      sort === 'id' ? a.id.localeCompare(b.id) : a.displayName.localeCompare(b.displayName))
  const toggle = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  async function run(action: () => Promise<void>) {
    try { await action() } catch (e) { notify(e instanceof Error ? e.message : 'Player operation failed', 'error') }
  }
  function exportIds(ids: string[]) {
    try { downloadJson('nexus-players.json', exportPlayers(project, ids)); notify('Player export prepared') }
    catch (e) { notify(e instanceof Error ? e.message : 'Export failed', 'error') }
  }
  async function applyBulk() {
    if (!selected.length) return
    if (bulk === 'tag') { setEditor({ kind: 'tag' }); return }
    if (bulk === 'remove' && !window.confirm('Remove selected players from the active roster? Their history and references will be retained.')) return
    await run(async () => {
      await execute({ type: 'bulk_players', playerIds: selected, action: bulk === 'remove' || bulk === 'restore' ? { type: bulk } :
        { type: 'availability', value: bulk as Availability } })
      setSelected([]); setProfile(null)
    })
  }
  async function inspect(file?: File) {
    if (!file) return
    try { const incoming = await readPlayers(file); preparePlayers(incoming, project, false); setIncludeHistory(false); setTransfer(incoming) }
    catch (e) { notify(e instanceof Error ? e.message : 'Import failed', 'error') }
    finally { if (input.current) input.current.value = '' }
  }
  const matches = transfer ? core.duplicates(project, transfer.players.flatMap(p => [p.displayName, ...(p.nicknames ?? [])])) : []
  return <>
    <PageHeading eyebrow="WORKSPACE" title="Player Intelligence" description="Manage profiles, situational builds and recorded participation." actions={<>
      <Button icon={Upload} onClick={() => input.current?.click()}>Import players</Button>
      <Button variant="primary" icon={Plus} disabled={project.archived} onClick={() => setEditor({ kind: 'player' })}>Add player</Button>
    </>} />
    <input ref={input} type="file" accept=".json,application/json" className="sr-only" aria-label="Import player JSON" onChange={e => void inspect(e.target.files?.[0])} />
    <Panel>
      <div className="panel-heading"><h2>Player roster</h2><span className="count-pill">{filtered.length}</span></div>
      <div className="roster-filters">
        <label className="roster-search"><Search size={16} /><input aria-label="Search players" placeholder="Search names, tags or playstyle" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <select aria-label="Filter by role" value={role} onChange={e => setRole(e.target.value)}><option value="">All roles</option>{project.guild.roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <select aria-label="Filter availability" value={availability} onChange={e => setAvailability(e.target.value)}><option value="">All availability</option><option value="available">Available</option><option value="unavailable">Unavailable</option><option value="unknown">Unknown</option></select>
        <select aria-label="Sort players" value={sort} onChange={e => setSort(e.target.value)}><option value="name">Name</option><option value="availability">Availability</option><option value="id">ID</option></select>
        <label className="check-label"><input type="checkbox" checked={removed} onChange={e => { setRemoved(e.target.checked); setSelected([]); setProfile(null) }} /> Removed</label>
      </div>
      <div className="roster-toolbar">
        <Button onClick={() => setSelected(filtered.every(p => selected.includes(p.id)) ? [] : filtered.map(p => p.id))}>{filtered.length > 0 && filtered.every(p => selected.includes(p.id)) ? 'Clear selection' : 'Select visible'}</Button>
        <Button disabled={selected.length < 2 || selected.length > 4} onClick={() => setCompare(true)}>Compare</Button>
        <Button icon={Download} disabled={!selected.length} onClick={() => exportIds(selected)}>Export selected</Button>
        <select aria-label="Bulk action" value={bulk} onChange={e => setBulk(e.target.value)}>
          <option value="available">Set available</option><option value="unavailable">Set unavailable</option><option value="unknown">Set unknown</option>
          <option value="tag">Add tag</option><option value="remove">Remove</option><option value="restore">Restore</option>
        </select><Button disabled={!selected.length || project.archived} onClick={() => void applyBulk()}>Apply ({selected.length})</Button>
      </div>
      {!filtered.length ? <EmptyState icon={UserRound} title="No matching players" description="Register a player or adjust the roster filters." /> :
        <div className="project-list">{filtered.map(p => <div className="library-row" key={p.id}>
          <input type="checkbox" aria-label={'Select ' + p.displayName} checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
          <span className="row-icon"><UserRound size={18} /></span><span className="row-main"><strong>{p.displayName}</strong><small>{roles(p.roleIds)} · {p.playstyle || 'No playstyle recorded'}</small></span>
          <span className="chip">{p.availability}</span><Button onClick={() => setProfile(p.id)}>Profile</Button>
        </div>)}</div>}
    </Panel>
    {player && <Panel className="data-section"><div className="panel-heading"><div><div className="eyebrow">PLAYER PROFILE</div><h2>{player.displayName}</h2></div><Button onClick={() => setProfile(null)}>Close</Button></div>
      <div className="detail-content">
        <p>ID · {player.id}</p><p>Nicknames · {player.nicknames?.join(', ') || 'None'}</p><p>Roles · {roles(player.roleIds)}</p>
        <p>Playstyle · {player.playstyle || 'Not recorded'}</p><p>Game weapon labels · {player.weaponLabels?.join(', ') || 'None'}</p>
        <p>Tags · {player.tags?.join(', ') || 'None'}</p><p>Availability · {player.availability}</p>
        <p>Source · {sourceLabel(player)} {player.source?.note && '· ' + player.source.note} {player.source?.recordedAt && '· ' + player.source.recordedAt.slice(0, 10)}</p>
        {(player.sourceHistory ?? []).map((s, i) => <p key={i}>Previous source · {s.kind} · {s.recordedAt.slice(0, 10)} · {s.note}</p>)}
        <p>Notes · {player.notes || 'None'}</p>
        <div className="inline-actions"><Button disabled={Boolean(player.removed) || project.archived} onClick={() => setEditor({ kind: 'player', player })}>Edit profile</Button>
          <Button onClick={() => exportIds([player.id])}>Export profile</Button>
          <Button disabled={Boolean(player.removed) || project.archived} onClick={() => setEditor({ kind: 'participation', player })}>Record participation</Button></div>
        <div className="inline-actions"><Button disabled={project.archived} onClick={() => {
          if (player.removed || window.confirm('Remove this player from the active roster? References will be retained.')) {
            void run(() => execute({ type: 'bulk_players', playerIds: [player.id], action: { type: player.removed ? 'restore' : 'remove' } }))
          }
        }}>{player.removed ? 'Restore player' : 'Remove player'}</Button></div>
        <h4>Saved builds</h4><Button disabled={Boolean(player.removed) || project.archived} onClick={() => setEditor({ kind: 'build', player })}>Add build</Button>
        {project.builds.filter(b => b.playerId === player.id).map(b => <div className="library-row recovery-row" key={b.id}>
          <span className="row-main"><strong>{b.name}{player.activeBuildId === b.id ? ' · Active' : ''}</strong><small>{b.situation || 'No situation'} · {b.source?.kind ?? 'unknown'} · {b.source?.note || 'No source details'}</small>
            <small>{b.weaponLabels?.join(', ') || 'No game weapon labels'}</small>
            {(b.sourceHistory ?? []).map((s, i) => <small key={i}>Previous source · {s.kind} · {s.note}</small>)}</span>
          <Button disabled={project.archived || Boolean(player.removed)} onClick={() => setEditor({ kind: 'build', player, build: b })}>Edit</Button>
          <Button disabled={player.activeBuildId === b.id || project.archived || Boolean(player.removed)} onClick={() => void run(() => execute({ type: 'put_player', player: { ...player, activeBuildId: b.id } }))}>Set active</Button>
          <Button disabled={project.archived} onClick={() => { if (window.confirm('Remove this build? Referenced history prevents removal.')) void run(() => execute({ type: 'remove_build', id: b.id, detach: true })) }}>Remove</Button>
        </div>)}
        <h4>Participation</h4>
        {(project.participation ?? []).filter(r => r.playerId === player.id).map(r => <p key={r.id}>{r.occurredAt.slice(0, 10)} · {r.eventName} · {r.status} · {r.source?.kind ?? 'unknown'}</p>)}
        <h4>Assignment history</h4>
        {(project.assignmentHistory ?? []).filter(r => r.playerId === player.id).map(r => <p key={r.commandId + r.playerId}>
          {r.timestamp.slice(0, 10)} · {r.assigned ? (r.reserve ? 'Reserved for' : 'Assigned to') : 'Removed from'} {project.teams.find(t => t.id === r.teamId)?.name ?? r.teamId}
          {r.buildId && ' · ' + (project.builds.find(b => b.id === r.buildId)?.name ?? r.buildId)}</p>)}
        <p>Current assignment · {project.teams.find(t => t.id === project.assignments.find(a => a.playerId === player.id)?.teamId)?.name ??
          (project.reserves?.some(a => a.playerId === player.id) ? 'Reserve · ' + (project.teams.find(t => t.id === project.reserves?.find(a => a.playerId === player.id)?.teamId)?.name ?? '') : 'Unassigned')}</p>
      </div>
    </Panel>}
    {editor?.kind === 'player' && <PlayerEditor player={editor.player} close={() => setEditor(null)} />}
    {editor?.kind === 'build' && <BuildEditor player={editor.player} build={editor.build} close={() => setEditor(null)} />}
    {editor?.kind === 'participation' && <ParticipationEditor player={editor.player} close={() => setEditor(null)} />}
    {editor?.kind === 'tag' && <Modal title="Add tag to selected players" onClose={() => setEditor(null)}>
      <AsyncForm submitLabel="Add tag" onClose={() => setEditor(null)} onSubmit={async data => {
        await execute({ type: 'bulk_players', playerIds: selected, action: { type: 'add_tag', tag: String(data.get('tag')).trim() } }); setSelected([])
      }}><Field label="Tag"><input name="tag" required maxLength={256} /></Field></AsyncForm></Modal>}
    {compare && <Modal title="Compare players" onClose={() => setCompare(false)}>
      <div className="comparison-list">{project.players.filter(p => selected.includes(p.id)).map(p => <section key={p.id}>
        <h3>{p.displayName}</h3><p>Roles · {roles(p.roleIds)}</p><p>Playstyle · {p.playstyle || 'Unknown'}</p>
        <p>Availability · {p.availability}</p><p>Builds · {project.builds.filter(b => b.playerId === p.id).length}</p><p>Source · {sourceLabel(p)}</p>
      </section>)}</div><Button onClick={() => setCompare(false)}>Close</Button></Modal>}
    {transfer && <Modal title="Review player import" description="Profiles receive new IDs. Existing players are never overwritten." onClose={() => setTransfer(null)}>
      <AsyncForm submitLabel="Import profiles" onClose={() => setTransfer(null)} onSubmit={async () => {
        await execute(preparePlayers(transfer, project, includeHistory)); notify('Player profiles imported')
      }}>
        <p>{transfer.players.length} profiles · {transfer.builds.length} builds · {(transfer.participation ?? []).length} participation records</p>
        {matches.length > 0 && <p className="data-warning">Matching names or nicknames exist. Import creates distinct copies.</p>}
        <label className="check-label"><input type="checkbox" checked={includeHistory} onChange={e => setIncludeHistory(e.target.checked)} />
          Include assignment history by matching team names</label>
      </AsyncForm></Modal>}
  </>
}
