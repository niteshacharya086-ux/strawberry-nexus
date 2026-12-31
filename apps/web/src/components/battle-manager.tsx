import { useState } from 'react'
import { Flag } from 'lucide-react'
import { AsyncForm, Button, EmptyState, Field, Modal, PageHeading, Panel } from './ui'
import { useWorkspace } from '../lib/workspace'
import { newId } from '../lib/projects'
import type { MapConfiguration, Phase, PhaseTeam, Preparation, Project, Strategy } from '../lib/models'

function BattleForm({ battle, close, saved }: { battle?: Strategy; close: () => void; saved: (id: string) => void }) {
  const { execute } = useWorkspace()
  return <Modal title={battle ? 'Edit battle' : 'Create battle'} onClose={close}>
    <AsyncForm submitLabel="Save battle" onClose={close} onSubmit={async data => {
      const next = { id: battle?.id ?? newId(), name: String(data.get('name')).trim(), phases: battle?.phases ?? [] }
      await execute({ type: 'put_strategy', strategy: next }); saved(next.id)
    }}><Field label="Battle name"><input name="name" required maxLength={256} defaultValue={battle?.name} /></Field></AsyncForm>
  </Modal>
}
function PhaseForm({ project, battle, phase, close }: { project: Project; battle: Strategy; phase?: Phase; close: () => void }) {
  const { execute } = useWorkspace()
  const [teams, setTeams] = useState<PhaseTeam[]>(() => structuredClone(phase?.teams ?? []))
  const [maps, setMaps] = useState<MapConfiguration[]>(() => structuredClone([
    ...(phase?.mapConfigurations ?? []),
    ...(phase?.boardIds ?? []).filter(id => !phase?.mapConfigurations?.some(m => m.boardId === id)).map(boardId => ({ boardId, versionId: null })),
  ]))
  function changeTeam(id: string, fn: (t: PhaseTeam) => PhaseTeam) {
    setTeams(ts => ts.map(t => t.teamId === id ? fn(t) : t))
  }
  function addTeam(id: string) {
    if (!id || teams.some(t => t.teamId === id)) return
    const assignments = project.assignments.filter(a => a.teamId === id)
    setTeams(ts => [...ts, { teamId: id, players: assignments.map(a => ({ playerId: a.playerId, buildId: a.buildId })) }])
  }
  return <Modal title={phase ? 'Edit phase' : 'Create phase'} description="Team rosters and build selections are stored independently for this phase." onClose={close}>
    <AsyncForm submitLabel="Save phase" onClose={close} onSubmit={async data => {
      const next: Phase = { id: phase?.id ?? newId(), name: String(data.get('name')).trim(),
        durationSeconds: Number(data.get('duration')), objectives: String(data.get('objectives')).split('\n').map(s => s.trim()).filter(Boolean),
        notes: String(data.get('notes')), instructions: String(data.get('instructions')), preparation: data.get('preparation') as Preparation,
        teams, boardIds: maps.map(m => m.boardId), mapConfigurations: maps }
      await execute({ type: 'put_phase', strategyId: battle.id, phase: next })
    }}>
      <Field label="Phase name"><input name="name" required maxLength={256} defaultValue={phase?.name} /></Field>
      <Field label="Duration (seconds)"><input name="duration" type="number" min=".001" max="31536000" step="any" required defaultValue={phase?.durationSeconds} /></Field>
      <Field label="Preparation"><select name="preparation" defaultValue={phase ? phase.preparation ?? 'unknown' : 'draft'}><option value="unknown">Unknown</option><option value="draft">Draft</option><option value="preparing">Preparing</option><option value="ready">Ready</option></select></Field>
      <Field label="Instructions"><textarea name="instructions" rows={3} maxLength={16384} defaultValue={phase?.instructions} /></Field>
      <Field label="Objectives (one per line)"><textarea name="objectives" rows={3} defaultValue={phase?.objectives.join('\n')} /></Field>
      <Field label="Phase notes"><textarea name="notes" rows={3} maxLength={16384} defaultValue={phase?.notes} /></Field>
      <Field label="Add team from current roster"><select value="" onChange={e => addTeam(e.target.value)}><option value="">Choose team</option>
        {project.teams.filter(t => !teams.some(x => x.teamId === t.id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      {teams.map(t => <section className="detail-content" key={t.teamId}>
        <div className="panel-heading"><h3>{project.teams.find(x => x.id === t.teamId)?.name}</h3>
          <Button onClick={() => setTeams(ts => ts.filter(x => x.teamId !== t.teamId))}>Remove team</Button></div>
        {t.players.map(p => <div className="library-row recovery-row" key={p.playerId}>
          <span className="row-main">{project.players.find(x => x.id === p.playerId)?.displayName}</span>
          <select aria-label={'Build for ' + (project.players.find(x => x.id === p.playerId)?.displayName ?? p.playerId)}
            value={p.buildId ?? ''} onChange={e => changeTeam(t.teamId, x => ({ ...x, players: x.players.map(y => y.playerId === p.playerId ? { ...y, buildId: e.target.value || null } : y) }))}>
            <option value="">No build</option>{project.builds.filter(b => b.playerId === p.playerId).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <Button onClick={() => changeTeam(t.teamId, x => ({ ...x, players: x.players.filter(y => y.playerId !== p.playerId) }))}>Remove</Button>
        </div>)}
        <Field label="Add phase player"><select value="" onChange={e => {
          const id = e.target.value
          if (id) changeTeam(t.teamId, x => ({ ...x, players: [...x.players, { playerId: id, buildId: project.players.find(p => p.id === id)?.activeBuildId ?? null }] }))
        }}><option value="">Choose player</option>{project.players.filter(p => !p.removed && !teams.some(x => x.players.some(y => y.playerId === p.id)))
          .map(p => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></Field>
      </section>)}
      <fieldset><legend>Tactical maps</legend>{project.boards.filter(b => !b.isTemplate).map(b => {
        const config = maps.find(m => m.boardId === b.id)
        return <div key={b.id} className="library-row recovery-row"><label className="check-label"><input type="checkbox" checked={Boolean(config)}
          onChange={e => setMaps(ms => e.target.checked ? [...ms, { boardId: b.id, versionId: null }] : ms.filter(m => m.boardId !== b.id))} />{b.name}</label>
          {config && <select aria-label={'Version for ' + b.name} value={config.versionId ?? ''} onChange={e => setMaps(ms => ms.map(m => m.boardId === b.id ? { ...m, versionId: e.target.value || null } : m))}>
            <option value="">Current map</option>{(project.mapVersions ?? []).filter(v => v.boardId === b.id).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}</div>
      })}</fieldset>
    </AsyncForm>
  </Modal>
}
function PhaseSummary({ phase, project }: { phase: Phase; project: Project }) {
  return <div className="detail-content"><h3>{phase.name}</h3><p>{phase.durationSeconds}s · {phase.preparation ?? 'unknown'}</p>
    <h4>Teams and builds</h4>{(phase.teams ?? []).map(t => <div key={t.teamId}><strong>{project.teams.find(x => x.id === t.teamId)?.name}</strong>
      <p>{t.players.map(p => (project.players.find(x => x.id === p.playerId)?.displayName ?? p.playerId) + ' · ' +
        (project.builds.find(b => b.id === p.buildId)?.name ?? 'No build')).join(' / ') || 'No players'}</p></div>)}
    <h4>Maps</h4><p>{phase.boardIds.map(id => project.boards.find(b => b.id === id)?.name ?? id).join(' / ') || 'None'}</p>
    <h4>Instructions</h4><p>{phase.instructions || 'None'}</p><h4>Objectives</h4><p>{phase.objectives.join(' / ') || 'None'}</p>
    <h4>Notes</h4><p>{phase.notes || 'None'}</p></div>
}
export function BattleManager() {
  const { active: project, execute, notify } = useWorkspace()
  const [battleId, setBattleId] = useState('')
  const [battleForm, setBattleForm] = useState<Strategy | 'new' | null>(null)
  const [phaseForm, setPhaseForm] = useState<Phase | 'new' | null>(null)
  const [compare, setCompare] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  if (!project) return <><PageHeading title="Battle Manager" description="Plan battle phases." /><Panel><EmptyState icon={Flag} title="Select a project" description="Open a project in File Manager." /></Panel></>
  const battle = project.strategies.find(s => s.id === battleId) ?? project.strategies[0]
  const run = (command: Parameters<typeof execute>[0]) => void execute(command).catch((e: unknown) => notify(e instanceof Error ? e.message : 'Operation failed', 'error'))
  return <>
    <PageHeading eyebrow="PLANNING" title="Battle Manager" description="Plan independent phase rosters, maps and preparation."
      actions={<Button variant="primary" disabled={project.archived} onClick={() => setBattleForm('new')}>Create battle</Button>} />
    <Panel><div className="panel-heading"><h2>Battles</h2></div><div className="roster-toolbar">
      <select aria-label="Current battle" value={battle?.id ?? ''} onChange={e => { setBattleId(e.target.value); setCompare([]) }}>
        <option value="" disabled>Select battle</option>{project.strategies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {battle && <><Button onClick={() => setBattleForm(battle)}>Edit battle</Button><Button onClick={() => {
        if (window.confirm('Remove this battle and its phases? Referenced phases must be unlinked first.')) run({ type: 'remove_strategy', id: battle.id })
      }}>Remove battle</Button></>}
    </div>{!battle && <EmptyState icon={Flag} title="No battles yet" description="Create a battle to start planning phases." />}</Panel>
    {battle && <Panel className="data-section"><div className="panel-heading"><div><h2>{battle.name}</h2>
      <p className="data-caption">{battle.phases.filter(p => p.preparation === 'ready').length} / {battle.phases.length} phases ready</p></div>
      <Button onClick={() => setPhaseForm('new')}>Add phase</Button></div>
      <Button disabled={compare.length < 2} onClick={() => setComparing(true)}>Compare phases</Button>
      {battle.phases.map((p, i) => <div className="detail-content" key={p.id}>
        <div className="roster-toolbar"><input type="checkbox" aria-label={'Compare ' + p.name} checked={compare.includes(p.id)}
          onChange={() => setCompare(c => c.includes(p.id) ? c.filter(id => id !== p.id) : [...c, p.id])} />
          <strong>{i + 1}. {p.name}</strong><span className="chip">{p.preparation ?? 'unknown'}</span>
          <Button onClick={() => setPhaseForm(p)}>Edit phase</Button>
          <Button disabled={i === 0} onClick={() => run({ type: 'move_phase', strategyId: battle.id, phaseId: p.id, index: i - 1 })}>Up</Button>
          <Button disabled={i === battle.phases.length - 1} onClick={() => run({ type: 'move_phase', strategyId: battle.id, phaseId: p.id, index: i + 1 })}>Down</Button>
          <Button onClick={() => run({ type: 'duplicate_phase', strategyId: battle.id, phaseId: p.id, newId: newId() })}>Duplicate</Button>
          <Button onClick={() => { if (window.confirm('Remove this phase?')) run({ type: 'remove_phase', strategyId: battle.id, phaseId: p.id }) }}>Remove</Button>
        </div><PhaseSummary phase={p} project={project} />
      </div>)}
    </Panel>}
    {battleForm && <BattleForm battle={battleForm === 'new' ? undefined : battleForm} close={() => setBattleForm(null)} saved={id => { setBattleId(id); setCompare([]) }} />}
    {phaseForm && battle && <PhaseForm project={project} battle={battle} phase={phaseForm === 'new' ? undefined : phaseForm} close={() => setPhaseForm(null)} />}
    {comparing && battle && <Modal title="Compare phases" onClose={() => setComparing(false)}><div className="comparison-list">
      {battle.phases.filter(p => compare.includes(p.id)).map(p => <PhaseSummary key={p.id} phase={p} project={project} />)}</div>
      <Button onClick={() => setComparing(false)}>Close</Button></Modal>}
  </>
}
