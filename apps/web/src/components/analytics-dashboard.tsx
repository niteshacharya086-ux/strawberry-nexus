import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { BarChart3 } from 'lucide-react'
import { Button, EmptyState, Field, PageHeading, Panel } from './ui'
import { useWorkspace } from '../lib/workspace'
import { core } from '../lib/core'
import { downloadJson } from '../lib/projects'
import { analyticsCsv, downloadCsv } from '../lib/analytics-export'
import type { AnalyticsFilter, Count, HistoryEvent, IntelligenceReport, PhaseSummary, Project } from '../lib/models'

const empty: AnalyticsFilter = { from: null, to: null, playerId: null, teamId: null, strategyId: null, phaseA: null, phaseB: null }
const charts = [
  ['participationStatus', 'Participation by recorded status'], ['participationByPlayer', 'Participation records by player'],
  ['participationSources', 'Participation sources'], ['teams', 'Current team distribution'],
  ['roles', 'Player role distribution'], ['loadoutLabels', 'Weapon labels in active assignments'],
  ['availability', 'Current availability'], ['profileSources', 'Profile source metadata'], ['preparation', 'Battle preparation'],
] as const
type ChartKey = typeof charts[number][0]
function PlayerFilter({ project, value, change }: { project: Project; value: string | null; change: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const options = useMemo(() => project.players.filter(p => p.id === value || p.displayName.toLowerCase().includes(query.toLowerCase())).slice(0, 100), [project.players, query, value])
  return <><Field label="Find player"><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search roster" /></Field>
    <Field label="Player"><select value={value ?? ''} onChange={e => change(e.target.value)}><option value="">All</option>
      {options.map(p => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></Field></>
}
function Chart({ title, rows }: { title: string; rows: Count[] }) {
  const [all, setAll] = useState(false)
  const sorted = [...rows].sort((a,b) => b.count-a.count || a.label.localeCompare(b.label))
  const visible = all ? sorted : sorted.slice(0, 12)
  const max = sorted[0]?.count ?? 0
  return <section className="panel analytics-chart"><div className="panel-heading"><h3>{title}</h3></div>
    {!max ? <p className="data-caption">No matching records.</p> : visible.map(r => <div className="chart-row" key={r.key}>
      <span title={r.label}>{r.label}</span><div className="chart-track" aria-hidden="true"><div style={{ width: (r.count/max*100) + '%' }} /></div><strong>{r.count}</strong>
    </div>)}
    {sorted.length > 12 && <Button onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : 'Show all ' + sorted.length}</Button>}
    <small>Calculated count · scale relative to largest row</small>
  </section>
}
function Pages<T>({ items, render }: { items: T[]; render: (item: T, index: number) => ReactNode }) {
  const [page, setPage] = useState(0)
  const current = Math.min(page, Math.max(0, Math.ceil(items.length/40)-1))
  return <>{items.length ? items.slice(current*40, (current+1)*40).map((item, i) => render(item, current*40+i)) : <p className="data-caption">No matching records.</p>}
    {items.length > 40 && <div className="roster-toolbar"><Button disabled={!current} onClick={() => setPage(current-1)}>Previous</Button>
      <span>{current+1} / {Math.ceil(items.length/40)}</span><Button disabled={(current+1)*40 >= items.length} onClick={() => setPage(current+1)}>Next</Button></div>}</>
}
function RecordedChange({ event }: { event: HistoryEvent }) {
  const [open, setOpen] = useState(false)
  return (event.before || event.after) && <details onToggle={e => setOpen(e.currentTarget.open)}><summary>Recorded values</summary>
    {open && <>{event.before && <><strong>Before</strong><pre>{JSON.stringify(event.before.record, null, 2)}</pre></>}
      {event.after && <><strong>After</strong><pre>{JSON.stringify(event.after.record, null, 2)}</pre></>}</>}
  </details>
}
function PhaseConfiguration({ phase, project }: { phase: PhaseSummary; project: Project }) {
  return <section className="detail-content"><h3>{phase.name}</h3>
    <p>{phase.preparation} · {phase.durationSeconds}s · {phase.teams} teams · {phase.players} players</p>
    <h4>Maps</h4><p>{phase.mapConfigurations.map(m => {
      const board = project.boards.find(b => b.id === m.boardId)?.name ?? m.boardId
      const version = m.versionId ? (project.mapVersions ?? []).find(v => v.id === m.versionId)?.name ?? m.versionId : 'Current'
      return board + ' · ' + version
    }).join(' / ') || 'None'}</p>
    <h4>Instructions</h4><p>{phase.instructions || 'None recorded'}</p>
    <h4>Objectives</h4><p>{phase.objectives.join(' / ') || 'None recorded'}</p>
    <h4>Notes</h4><p>{phase.notes || 'None recorded'}</p>
  </section>
}
function PrintSummary({ report, filter, project }: { report: IntelligenceReport; filter: AnalyticsFilter; project: Project }) {
  const players = new Map(project.players.map(p => [p.id, p.displayName]))
  return <div className="print-summary"><h1>{project.name} · Analytics report</h1>
    <p>Revision {report.revision} · Calculation version {report.calculationVersion}</p>
    <p>Recorded dates {filter.from ?? 'beginning'} to {filter.to ?? 'present'} (UTC). Current snapshots are not date-filtered.</p>
    <p>Player {project.players.find(p => p.id === filter.playerId)?.displayName ?? 'All'} · Team {project.teams.find(t => t.id === filter.teamId)?.name ?? 'All'} · Battle {project.strategies.find(s => s.id === filter.strategyId)?.name ?? 'All'}</p>
    <p>Players {report.players} · Active assignments {report.activeAssignments} · Reserves {report.reserves} · Missing roles {report.missingRoles} · Missing loadout labels {report.missingLoadoutLabels}</p>
    {charts.map(([key, title]) => <section key={key}><h2>{title}</h2>{report[key].length
      ? <table><thead><tr><th>Recorded category</th><th>Calculated count</th></tr></thead><tbody>{report[key].map(r => <tr key={r.key}><td>{r.label}</td><td>{r.count}</td></tr>)}</tbody></table>
      : <p>No matching records.</p>}</section>)}
    <h2>Current phases</h2>{report.phases.map(p => <p key={p.id}>{p.name} · {p.preparation} · {p.players} players · {p.maps} maps</p>)}
    <p>Recorded participation entries {report.participation.length} · Assignment events {report.assignments.length} · Build and strategy events {report.history.length}</p>
    {report.comparisonPhases && <><h2>Compared phase configurations</h2>
      {report.comparisonPhases.map(p => <PhaseConfiguration key={p.id} phase={p} project={project} />)}</>}
    {report.phaseComparison && <><h2>Phase placement differences</h2>{report.phaseComparison.map(d => <p key={d.playerId}>
      {players.get(d.playerId) ?? d.playerId} · {d.beforeTeamId ?? 'None'} / {d.beforeBuildId ?? 'No build'} → {d.afterTeamId ?? 'None'} / {d.afterBuildId ?? 'No build'}</p>)}</>}
  </div>
}
export function AnalyticsDashboard() {
  const { active: project, notify } = useWorkspace()
  const [draft, setDraft] = useState<AnalyticsFilter>(empty)
  const [filter, setFilter] = useState<AnalyticsFilter>(empty)
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done, { once: true })
    try { window.print() } catch { done() }
    return () => window.removeEventListener('afterprint', done)
  }, [printing])
  const names = useMemo(() => ({
    players: new Map(project?.players.map(p => [p.id, p.displayName])),
    teams: new Map(project?.teams.map(t => [t.id, t.name])),
    builds: new Map(project?.builds.map(b => [b.id, b.name])),
  }), [project])
  const result = useMemo(() => {
    if (!project) return { report: null, error: '' }
    try { return { report: core.analytics(project, filter), error: '' } }
    catch (e) { return { report: null, error: e instanceof Error ? e.message : 'Report unavailable' } }
  }, [project, filter])
  if (!project) return <><PageHeading title="Analytics" description="Report on local project records." /><Panel><EmptyState icon={BarChart3} title="Select a project" description="Open a project in File Manager." /></Panel></>
  const report = result.report
  const phases = project.strategies.filter(s => !draft.strategyId || s.id === draft.strategyId).flatMap(s => s.phases.map(p => ({ id: p.id, name: s.name + ' · ' + p.name })))
  const player = (id: string) => names.players.get(id) ?? id
  const team = (id: string) => names.teams.get(id) ?? id
  const build = (id: string | null) => id ? names.builds.get(id) ?? id : 'No build'
  const change = (key: keyof AnalyticsFilter, value: string) => setDraft(f => ({ ...f, [key]: value || null,
    ...(key === 'strategyId' ? { phaseA: null, phaseB: null } : {}) }))
  const scope = (key: 'teamId' | 'strategyId', label: string, options: { id: string; name: string }[]) =>
    <Field label={label}><select value={draft[key] ?? ''} onChange={e => change(key, e.target.value)}><option value="">All</option>
      {options.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
  return <>
    <div className="analytics-ui">
    <PageHeading eyebrow="REPORTING" title="Analytics" description="Calculated summaries of the selected project's recorded data."
      actions={report && <><Button onClick={() => downloadJson('nexus-analytics.json', JSON.stringify({ format: 'nexus-analytics', version: 1, projectId: project.id, filter, report }, null, 2))}>Export JSON</Button>
        <Button onClick={() => { try { downloadCsv('nexus-analytics.csv', analyticsCsv(report, filter)) } catch (e) { notify(String(e), 'error') } }}>Export CSV</Button>
        <Button onClick={() => setPrinting(true)}>Print report</Button></>} />
    <Panel><div className="panel-heading"><h2>Report filters</h2></div>
      <form className="analytics-filters" onSubmit={e => { e.preventDefault(); setFilter({ ...draft }) }}>
        <Field label="From date (UTC)"><input type="date" value={draft.from ?? ''} onChange={e => change('from', e.target.value)} /></Field>
        <Field label="To date (UTC)"><input type="date" value={draft.to ?? ''} onChange={e => change('to', e.target.value)} /></Field>
        <PlayerFilter project={project} value={draft.playerId} change={id => change('playerId', id)} />
        {scope('teamId', 'Team', project.teams)}{scope('strategyId', 'Battle', project.strategies)}
        {(['phaseA', 'phaseB'] as const).map((key, i) => <Field key={key} label={'Compare phase ' + (i+1)}><select value={draft[key] ?? ''} onChange={e => change(key, e.target.value)}>
          <option value="">Choose phase</option>{phases.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>)}
        <div className="roster-toolbar"><Button type="submit" variant="primary">Apply filters</Button><Button onClick={() => { setDraft(empty); setFilter(empty) }}>Reset</Button></div>
      </form>
      <p className="data-caption">Dates apply to participation, assignment and change events. Current snapshots have no historical date filter. Team filtering uses current membership for participation and build history. Battle filtering applies to phases and strategy history.</p>
    </Panel>
    {result.error && <p className="form-error" role="alert">{result.error}</p>}
    {report && <div className="analytics-screen">
      <Panel><div className="panel-heading"><h2>Summary</h2><span className="chip">Revision {report.revision}</span></div>
        <div className="report-grid">{[['Players', report.players], ['Active assignments', report.activeAssignments], ['Reserves', report.reserves],
          ['Missing roles', report.missingRoles], ['Missing loadout labels', report.missingLoadoutLabels], ['Participation records', report.participation.length]]
          .map(([label, value]) => <div className="report-cell" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
        <p className="data-caption">Recorded values come from project records. Manual, imported, observed and calculated sources are shown when supplied. Counts are calculated. Unknown and missing values remain explicit. Multiple roles or labels can count one player more than once.</p>
      </Panel>
      <div className="analytics-grid">{charts.map(([key, title]) => <Chart key={key as ChartKey} title={title} rows={report[key]} />)}</div>
      <Panel><div className="panel-heading"><h2>Current phase summaries</h2></div>
        <Pages items={report.phases} render={p => <div className="library-row recovery-row" key={p.id}><span className="row-main"><strong>{p.name}</strong>
          <small>{project.strategies.find(s => s.id === p.strategyId)?.name} · {p.preparation}</small></span>
          <span>{p.players} players · {p.teams} teams · {p.maps} maps · {p.durationSeconds}s</span></div>} />
      </Panel>
      {report.phaseComparison && <Panel><div className="panel-heading"><h2>Phase comparison</h2></div>
        <div className="comparison-list">{report.comparisonPhases?.map(p => <PhaseConfiguration key={p.id} phase={p} project={project} />)}</div>
        <h3>Placement differences</h3>
        <Pages items={report.phaseComparison} render={d => <div className="library-row recovery-row" key={d.playerId}>
          <span className="row-main">{player(d.playerId)}</span><span>{d.beforeTeamId ? team(d.beforeTeamId) : 'Absent'} · {build(d.beforeBuildId)} → {d.afterTeamId ? team(d.afterTeamId) : 'Absent'} · {build(d.afterBuildId)}</span></div>} />
      </Panel>}
      <Panel><div className="panel-heading"><h2>Participation records</h2></div><Pages items={report.participation} render={r =>
        <div className="library-row recovery-row" key={r.id}><span className="row-main">{player(r.playerId)} · {r.eventName}<small>{r.occurredAt} · {r.source?.kind ?? 'Source missing'}</small></span><span>{r.status}</span></div>} /></Panel>
      <Panel><div className="panel-heading"><h2>Assignment history</h2></div><Pages items={report.assignments} render={(r, i) =>
        <div className="library-row recovery-row" key={i}><span className="row-main">{player(r.playerId)} · {team(r.teamId)}
          <small>{r.timestamp} · {r.assigned ? 'Assigned' : 'Removed'} · {r.reserve ? 'Reserve' : 'Active'} · {build(r.buildId)}</small></span></div>} /></Panel>
      {(['build', 'strategy'] as const).map(kind => <Panel key={kind}><div className="panel-heading"><h2>{kind === 'build' ? 'Build history' : 'Strategy history'}</h2></div>
        <p className="data-caption">Local changes are recorded from the introduction of change tracking.</p>
        <Pages items={report.history.filter(h => h.kind === kind)} render={(h, i) => <div className="library-row recovery-row" key={i}>
          <span className="row-main">{h.entityName} · {h.action}<small>{h.timestamp}</small>
            <RecordedChange event={h} /></span></div>} /></Panel>)}
    </div>}
    </div>
    {report && printing && <PrintSummary report={report} filter={filter} project={project} />}
  </>
}
