import { Building2, FolderOpen, Plus, Pencil, SlidersHorizontal } from 'lucide-react'
import { Button, EmptyState, PageHeading, Panel } from '../components/ui'
import { navigate, type Page } from '../components/navigation'
import type { DialogKind } from '../components/dialogs'
import { useWorkspace } from '../lib/workspace'
import { AnalyticsDashboard } from '../components/analytics-dashboard'
import { DataManager } from '../components/data-manager'
import { PlayerIntelligence } from '../components/player-intelligence'
import { TeamBuilder } from '../components/team-builder'
import { TacticalMap } from '../components/tactical-map'
import { BattleManager } from '../components/battle-manager'
import { ReplayRoom } from '../components/replay-room'

export function ModulePage({ page, open }: { page: Exclude<Page, 'dashboard'>; open: (kind: DialogKind) => void }) {
  const { active, execute, notify, reducedMotion, setReducedMotion } = useWorkspace()
  if (page === 'files') return <DataManager open={open} />
  if (page === 'players') return <PlayerIntelligence key={active?.id ?? 'none'} />
  if (page === 'teams') return <TeamBuilder key={active?.id ?? 'none'} />
  if (page === 'map') return <TacticalMap key={active?.id ?? 'none'} />
  if (page === 'battle') return <BattleManager key={active?.id ?? 'none'} />
  if (page === 'replay') return <ReplayRoom key={active?.id ?? 'none'} />
  if (page === 'analytics') return <AnalyticsDashboard key={active?.id ?? 'none'} />
  if (page === 'settings') return <>
    <PageHeading eyebrow="MANAGEMENT" title="Settings" description="Preferences for this browser workspace." />
    <Panel><div className="panel-heading"><div><div className="eyebrow">INTERFACE</div><h2>Workspace preferences</h2></div><SlidersHorizontal size={19} /></div>
      <label className="setting-row"><span className="row-main"><strong>Reduce motion</strong><small>Disable page transitions and interface animations.</small></span>
        <input type="checkbox" className="toggle" checked={reducedMotion} onChange={e => setReducedMotion(e.target.checked)} /></label>
      <div className="setting-row"><span className="row-main"><strong>Data storage</strong><small>Projects are stored in this browser's IndexedDB. Export backups from File Manager.</small></span></div>
    </Panel></>
  const details = {
    guild: ['Guild Management', 'Manage your selected guild and role vocabulary.', Building2],
  } as const
  const [title, description, Icon] = details[page]
  const action = !active ? undefined : page === 'guild' ? <><Button icon={Plus} onClick={() => open('role')}>Add role</Button><Button icon={Pencil} onClick={() => open('guild')}>Edit guild</Button></> :
    undefined
  let content
  if (!active) content = <EmptyState icon={FolderOpen} title="Select a project" description="Create a project or open one from your file library." action={<Button onClick={() => navigate('files')}>Open file manager</Button>} />
  else if (page === 'guild') content = <div className="detail-content">
    <h3>{active.guild.name}</h3><p>{active.guild.description || 'No guild description added.'}</p>
    <h4>Role vocabulary</h4>{active.guild.roles.length ? <div className="chips">{active.guild.roles.map(r => <span className="chip" key={r.id}>{r.name}</span>)}</div> : <p>No roles defined yet.</p>}
    <div className="inline-actions"><Button onClick={() => void execute({ type: 'set_archived', archived: !active.archived }).catch((e: unknown) => notify(e instanceof Error ? e.message : 'Update failed', 'error'))}>{active.archived ? 'Restore project' : 'Archive project'}</Button></div>
  </div>

  return <><PageHeading eyebrow="WORKSPACE" title={title} description={description} actions={action} />
    <Panel><div className="panel-heading"><div><div className="eyebrow">{active?.name ?? 'WORKSPACE'}</div><h2>{title}</h2></div><Icon size={19} /></div>{content}</Panel>
  </>
}
