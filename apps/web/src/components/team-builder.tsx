import { useMemo, useState } from 'react'
import { Plus, UsersRound } from 'lucide-react'
import { AsyncForm, Button, EmptyState, Field, Modal, PageHeading, Panel } from './ui'
import { useWorkspace } from '../lib/workspace'
import { core } from '../lib/core'
import { newId } from '../lib/projects'
import type { Assignment, CompositionRules, Placement, Project, Suggestion, Team, TeamTemplate } from '../lib/models'

const defaults: CompositionRules = { roleWeight: 50, availabilityWeight: 30, weaponWeight: 20, allowUnknown: true, weaponTargets: [] }
type Edit = { mode: 'team' | 'template'; initial?: Team | TeamTemplate; existing?: Team }
function TeamEditor({ edit, close }: { edit: Edit; close: () => void }) {
  const { active, execute } = useWorkspace()
  if (!active) return null
  const initial = edit.initial
  const rules = initial?.rules ?? defaults
  return <Modal title={edit.mode === 'template' ? 'Save team template' : edit.existing ? 'Edit team' : 'Create team'} onClose={close}>
    <AsyncForm submitLabel={edit.mode === 'template' ? 'Save template' : edit.existing ? 'Save team' : 'Create team'} onClose={close} onSubmit={async data => {
      const weaponTargets = String(data.get('labels') ?? '').split('\n').filter(s => s.trim()).map(line => {
        const at = line.lastIndexOf('=')
        const label = line.slice(0, at).trim()
        const count = Number(line.slice(at + 1).trim())
        if (at < 1 || !label || !Number.isInteger(count) || count < 0) throw new Error('Use one label = count per line.')
        return { label, count }
      })
      const config = { name: String(data.get('name')).trim(), capacity: Number(data.get('capacity')),
        desiredRoles: active.guild.roles.map(r => ({ roleId: r.id, count: Number(data.get('role-' + r.id) ?? 0) })).filter(r => r.count > 0),
        rules: { roleWeight: Number(data.get('roleWeight')), availabilityWeight: Number(data.get('availabilityWeight')),
          weaponWeight: Number(data.get('weaponWeight')), allowUnknown: data.has('allowUnknown'), weaponTargets } }
      if (edit.mode === 'template') await execute({ type: 'put_team_template', template: { ...config, id: newId() } })
      else await execute({ type: 'put_team', team: { ...config, id: edit.existing?.id ?? newId() } })
    }}>
      <Field label="Team name"><input name="name" required maxLength={256} defaultValue={edit.existing?.name ?? initial?.name ?? ''} /></Field>
      <Field label="Capacity"><input name="capacity" type="number" required min={1} max={1000} defaultValue={initial?.capacity ?? 5} /></Field>
      {active.guild.roles.map(r => <Field key={r.id} label={'Desired ' + r.name + ' slots'}><input type="number" name={'role-' + r.id} min={0} max={1000} defaultValue={initial?.desiredRoles.find(t => t.roleId === r.id)?.count ?? 0} /></Field>)}
      <Field label="Game weapon label targets"><textarea name="labels" rows={3} defaultValue={rules.weaponTargets.map(t => t.label + ' = ' + t.count).join('\n')} placeholder="One user-provided label = count per line" /></Field>
      {(['roleWeight', 'availabilityWeight', 'weaponWeight'] as const).map(key => <Field key={key} label={key}><input name={key} type="number" required min={0} max={100} defaultValue={rules[key]} /></Field>)}
      <label className="check-label"><input type="checkbox" name="allowUnknown" defaultChecked={rules.allowUnknown} /> Allow unknown availability</label>
    </AsyncForm></Modal>
}

function PlacementEditor({ ids, teamId: initialTeam, reserve: initialReserve, close }: { ids: string[]; teamId: string; reserve: boolean; close: () => void }) {
  const { active, execute } = useWorkspace()
  const [picked, setPicked] = useState(ids)
  const [teamId, setTeamId] = useState(initialTeam)
  const [reserve, setReserve] = useState(initialReserve)
  const [builds, setBuilds] = useState<Record<string, string>>({})
  const [confirmed, setConfirmed] = useState(false)
  if (!active) return null
  const placements: Placement[] = picked.map(id => ({ playerId: id, teamId, reserve,
    buildId: builds[id] === undefined ? active.players.find(p => p.id === id)?.activeBuildId ?? null : builds[id] || null }))
  const moves = placements.filter(p => {
    const old = active.assignments.find(a => a.playerId === p.playerId)
    const bench = active.reserves?.find(a => a.playerId === p.playerId)
    const prior = old ?? bench
    return prior && (prior.teamId !== p.teamId || prior.buildId !== p.buildId || Boolean(bench) !== reserve)
  })
  const reset = () => setConfirmed(false)
  return <Modal title={picked.length > 1 ? 'Place players' : 'Assign player'} description="Review placements before saving." onClose={close}>
    <AsyncForm submitLabel="Confirm placement" onClose={close} onSubmit={async () => {
      if (moves.length && !confirmed) throw new Error('Confirm the existing assignment changes first.')
      await execute({ type: 'place_players', placements, confirmMoves: confirmed })
    }}>
      {ids.length === 0 && <Field label="Player"><select value={picked[0] ?? ''} required onChange={e => { setPicked([e.target.value]); setBuilds({}); reset() }}>
        <option value="">Select player</option>{active.players.filter(p => !p.removed).map(p => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></Field>}
      <Field label="Team"><select value={teamId} required onChange={e => { setTeamId(e.target.value); reset() }}>
        <option value="">Select team</option>{active.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <label className="check-label"><input type="checkbox" checked={reserve} onChange={e => { setReserve(e.target.checked); reset() }} /> Reserve placement</label>
      {placements.map(p => <Field key={p.playerId} label={placements.length === 1 ? 'Build' : (active.players.find(x => x.id === p.playerId)?.displayName ?? '') + ' build'}>
        <select value={p.buildId ?? ''} onChange={e => { setBuilds(b => ({ ...b, [p.playerId]: e.target.value })); reset() }}>
          <option value="">No build</option>{active.builds.filter(b => b.playerId === p.playerId).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select></Field>)}
      {moves.length > 0 && <label className="data-warning check-label"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        I confirm changing {moves.length} existing placement(s).</label>}
      {!picked.length && <p className="data-caption">Select a player to continue.</p>}
    </AsyncForm></Modal>
}

function Analysis({ project, team }: { project: Project; team: Team }) {
  const report = useMemo(() => {
    try { return { value: core.analyzeTeam(project, team.id), error: '' } }
    catch (e) { return { value: null, error: e instanceof Error ? e.message : 'Analysis failed' } }
  }, [project, team.id])
  if (!report.value) return <p role="alert">{report.error}</p>
  const r = report.value
  const role = (id: string) => project.guild.roles.find(x => x.id === id)?.name ?? id
  return <div className="detail-content">
    <div className="report-grid"><div className="report-cell"><small>Active slots</small><strong>{r.size} / {r.capacity}</strong></div>
      <div className="report-cell"><small>Reserves</small><strong>{r.reserves}</strong></div>
      <div className="report-cell"><small>Rule score</small><strong>{r.score === null ? 'N/A' : Math.round(r.score * 100) + '%'}</strong></div></div>
    <h4>Role distribution</h4><p>{r.roles.map(x => role(x.roleId) + ' · ' + x.count).join(' / ') || 'No roles recorded'}</p>
    <h4>Missing roles</h4><p>{r.missingRoles.map(x => role(x.roleId) + ' · ' + x.count).join(' / ') || 'No missing role slots'}</p>
    <h4>Game weapon label distribution</h4><p>{r.weapons.map(x => x.label + ' · ' + x.count + (x.target ? ' / ' + x.target : '')).join(' · ') || 'No labels recorded'}</p>
    {r.issues.map((issue, i) => <p className="data-warning" key={i}>{issue.playerId && (project.players.find(p => p.id === issue.playerId)?.displayName ?? issue.playerId) + ' · '}
      {issue.code === 'missing_role' ? 'Unfilled role slot' : issue.message}</p>)}
  </div>
}

export function TeamBuilder() {
  const { active, execute, notify } = useWorkspace()
  const [teamId, setTeamId] = useState('')
  const [edit, setEdit] = useState<Edit | null>(null)
  const [placement, setPlacement] = useState<{ ids: string[]; teamId: string; reserve: boolean } | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [compare, setCompare] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const placed = useMemo(() => new Map<string, Assignment & { reserve: boolean }>([...(active?.assignments ?? []).map(a => [a.playerId, { ...a, reserve: false }] as const),
    ...(active?.reserves ?? []).map(a => [a.playerId, { ...a, reserve: true }] as const)]), [active])
  const roster = useMemo(() => (active?.players ?? []).filter(p => !p.removed && [p.displayName, ...(p.nicknames ?? []), ...(p.tags ?? [])]
    .some(n => n.toLowerCase().includes(query.trim().toLowerCase()))).sort((a, b) => a.displayName.localeCompare(b.displayName)), [active, query])
  if (!active) return <><PageHeading title="Team Builder" description="Organize teams in a local project." /><Panel><EmptyState icon={UsersRound} title="Select a project" description="Open a project in File Manager." /></Panel></>
  const project = active
  const team = project.teams.find(t => t.id === teamId) ?? project.teams[0]
  const toggle = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  const openPlace = (ids: string[], id: string, reserve = false) => { if (id) setPlacement({ ids, teamId: id, reserve }) }
  function drop(event: React.DragEvent, id: string, reserve = false) {
    event.preventDefault()
    try {
      const ids: unknown = JSON.parse(event.dataTransfer.getData('application/x-nexus-players'))
      if (Array.isArray(ids) && ids.every(x => typeof x === 'string' && project.players.some(p => p.id === x && !p.removed))) openPlace(ids, id, reserve)
    } catch { /* Ignore unrelated drag data. */ }
  }
  async function unplace(a: Assignment) {
    if (!window.confirm('Remove this confirmed placement?')) return
    try { await execute({ type: 'unassign', playerId: a.playerId }) }
    catch (e) { notify(e instanceof Error ? e.message : 'Removal failed', 'error') }
  }
  const name = (id: string) => project.players.find(p => p.id === id)?.displayName ?? id
  const maxPage = Math.max(0, Math.ceil(roster.length / 40) - 1)
  const currentPage = Math.min(page, maxPage)
  return <>
    <PageHeading eyebrow="WORKSPACE" title="Team Builder" description="Plan confirmed teams, reserves and composition rules." actions={<>
      <Button disabled={!team || !project.players.some(p => !p.removed)} onClick={() => team && openPlace([], team.id)}>Assign player</Button>
      <Button variant="primary" icon={Plus} disabled={project.archived} onClick={() => setEdit({ mode: 'team' })}>Create team</Button></>} />
    <Panel><div className="panel-heading"><h2>Teams</h2><Button disabled={compare.length < 2 || compare.length > 4} onClick={() => setComparing(true)}>Compare teams</Button></div>
      <div className="project-list">{project.teams.map(t => <div className="library-row recovery-row" key={t.id}
        onDragOver={e => e.preventDefault()} onDrop={e => drop(e, t.id)}>
        <input type="checkbox" aria-label={'Compare ' + t.name} checked={compare.includes(t.id)} onChange={() => setCompare(c => c.includes(t.id) ? c.filter(x => x !== t.id) : [...c, t.id])} />
        <Button variant={team?.id === t.id ? 'primary' : 'secondary'} onClick={() => { setTeamId(t.id); setSuggestions(null) }}>{t.name}</Button>
        <span className="row-main">{project.assignments.filter(a => a.teamId === t.id).length} / {t.capacity} active</span>
        <Button onClick={() => setEdit({ mode: 'team', initial: t, existing: t })}>Edit</Button>
        <Button onClick={() => setEdit({ mode: 'team', initial: { ...t, name: (t.name.slice(0, 249) + ' copy') } })}>Duplicate</Button>
        <Button onClick={() => setEdit({ mode: 'template', initial: t })}>Save template</Button>
      </div>)}</div>
      {!project.teams.length && <EmptyState icon={UsersRound} title="No teams yet" description="Create a team or use a saved template." />}
      {project.teamTemplates?.map(t => <div className="library-row recovery-row" key={t.id}><span className="row-main">Template · {t.name}</span>
        <Button onClick={() => setEdit({ mode: 'team', initial: t })}>Use template</Button>
        <Button onClick={() => { if (window.confirm('Remove this template?')) void execute({ type: 'remove_team_template', id: t.id }).catch((e: unknown) => notify(String(e), 'error')) }}>Remove</Button></div>)}
    </Panel>
    {team && <Panel className="data-section"><div className="panel-heading"><h2>{team.name}</h2>
      <Button onClick={() => { try { setSuggestions(core.suggestTeam(project, team.id)) } catch (e) { notify(String(e), 'error') } }}>Review suggestions</Button></div>
      <Analysis project={project} team={team} />
      {[false, true].map(reserve => <div className="drop-zone" key={String(reserve)} onDragOver={e => e.preventDefault()} onDrop={e => drop(e, team.id, reserve)}>
        <div className="panel-heading"><h3>{reserve ? 'Reserves' : 'Active members'}</h3><Button onClick={() => openPlace([], team.id, reserve)}>Add {reserve ? 'reserve' : 'member'}</Button></div>
        {(reserve ? project.reserves ?? [] : project.assignments).filter(a => a.teamId === team.id).map(a => <div className="library-row recovery-row" key={a.playerId}>
          <span className="row-main">{name(a.playerId)} · {project.builds.find(b => b.id === a.buildId)?.name ?? 'No build'}</span>
          <Button onClick={() => openPlace([a.playerId], team.id, reserve)}>Change</Button><Button onClick={() => void unplace(a)}>Unassign</Button></div>)}
        <p className="data-caption">Drop players here to review placement.</p>
      </div>)}
    </Panel>}
    <Panel className="data-section"><div className="panel-heading"><h2>Player pool</h2><Button disabled={!selected.length || !team} onClick={() => team && openPlace(selected, team.id)}>Place selected ({selected.length})</Button></div>
      <div className="roster-filters"><input aria-label="Search team players" placeholder="Search players" value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} /></div>
      {roster.slice(currentPage * 40, (currentPage + 1) * 40).map(p => <div className="library-row recovery-row" key={p.id} draggable onDragStart={e => {
        e.dataTransfer.setData('application/x-nexus-players', JSON.stringify(selected.includes(p.id) ? selected : [p.id]))
      }}><input type="checkbox" aria-label={'Select ' + p.displayName} checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
        <span className="row-main">{p.displayName} · {p.availability}<small>{placed.get(p.id) ? project.teams.find(t => t.id === placed.get(p.id)?.teamId)?.name + (placed.get(p.id)?.reserve ? ' · Reserve' : '') : 'Unplaced'}</small></span>
        <Button disabled={!team || p.availability === 'unavailable'} onClick={() => team && openPlace([p.id], team.id)}>Place</Button></div>)}
      <div className="roster-toolbar"><Button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</Button>
        <span>{currentPage + 1} / {maxPage + 1}</span><Button disabled={currentPage >= maxPage} onClick={() => setPage(currentPage + 1)}>Next</Button></div>
    </Panel>
    <Panel className="data-section"><div className="panel-heading"><h2>Assignment history</h2></div>
      {(project.assignmentHistory ?? []).slice(-50).reverse().map(h => <p className="data-caption" key={h.commandId + h.playerId}>
        {h.timestamp.slice(0, 10)} · {name(h.playerId)} · {h.assigned ? 'Placed' : 'Removed'} · {project.teams.find(t => t.id === h.teamId)?.name} {h.reserve && '(reserve)'}</p>)}
    </Panel>
    {edit && <TeamEditor edit={edit} close={() => setEdit(null)} />}
    {placement && <PlacementEditor {...placement} close={() => { setPlacement(null); setSelected([]) }} />}
    {comparing && <Modal title="Compare teams" onClose={() => setComparing(false)}><div className="comparison-list">
      {project.teams.filter(t => compare.includes(t.id)).map(t => <section key={t.id}><h3>{t.name}</h3><Analysis project={project} team={t} /></section>)}
    </div><Button onClick={() => setComparing(false)}>Close</Button></Modal>}
    {suggestions && team && <Modal title="Review suggestions" description="Suggestions never change confirmed placements." onClose={() => setSuggestions(null)}>
      {suggestions.map(s => <div className="library-row recovery-row" key={s.playerId}><span className="row-main">{name(s.playerId)}<small>{s.reason}</small></span>
        <Button onClick={() => { setSuggestions(null); openPlace([s.playerId], team.id) }}>Review</Button></div>)}
      {!suggestions.length && <p className="data-caption">No eligible suggestions for this team.</p>}</Modal>}
  </>
}
