import { ArrowRight, ArrowUpRight, Database, FolderKanban, Layers3, UsersRound, Map, Plus, Cpu, WifiOff, Clock3, Check, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, EmptyState, Panel, Tooltip } from '../components/ui'
import { HeroArt } from '../components/hero-art'
import { navigate } from '../components/navigation'
import { useWorkspace } from '../lib/workspace'

function Metric({ icon: Icon, label, value, detail, tone }: { icon: LucideIcon; label: string; value: number; detail: string; tone: string }) {
  return <div className="metric-card"><div className="metric-top"><span className={'metric-icon ' + tone}><Icon size={19} strokeWidth={1.7} /></span><span className="metric-indicator" /></div>
    <div className="metric-value">{value.toLocaleString()}</div><div className="metric-label">{label}</div><div className="metric-detail">{detail}</div></div>
}
export function Dashboard({ onCreate }: { onCreate: () => void }) {
  const { projects, select } = useWorkspace()
  const live = projects.filter(p => !p.archived)
  const sum = (key: 'players' | 'teams' | 'boards') => live.reduce((n, p) => n + (key === 'players' ? p.players.filter(player => !player.removed).length : p[key].length), 0)
  return <div className="dashboard">
    <section className="hero"><HeroArt />
      <div className="hero-content"><div className="hero-kicker"><span /> NEXUS WORKSPACE</div>
        <h1>Guild command center</h1>
        <p>Plan strategies, organize your roster, and bring your guild's intelligence together in one local workspace.</p>
        <div className="hero-actions"><Button variant="primary" icon={Plus} onClick={onCreate}>Create project</Button>
          <Button variant="ghost" onClick={() => navigate('files')}>Open file manager <ArrowRight size={15} /></Button></div>
      </div>
    </section>
    <div className="section-heading"><div><div className="eyebrow">WORKSPACE METRICS</div><h2>Workspace overview</h2></div><span className="live-label"><span /> Local data</span></div>
    <div className="metric-grid">
      <Metric icon={FolderKanban} label="Projects" value={live.length} detail="Active workspaces" tone="red" />
      <Metric icon={UsersRound} label="Players" value={sum('players')} detail="Roster entries" tone="purple" />
      <Metric icon={Layers3} label="Teams" value={sum('teams')} detail="Team compositions" tone="blue" />
      <Metric icon={Map} label="Tactical boards" value={sum('boards')} detail="Planning surfaces" tone="red" />
    </div>
    <div className="dashboard-grid">
      <Panel className="recent-panel"><div className="panel-heading"><div><div className="eyebrow">PROJECT LIBRARY</div><h2>Recent projects</h2></div>
        <button className="text-link" onClick={() => navigate('files')}>View all <ArrowUpRight size={15} /></button></div>
        {live.length === 0 ? <EmptyState icon={FolderKanban} title="No projects yet" description="Create your first project to start organizing your guild's plans and roster." action={<Button icon={Plus} onClick={onCreate}>Create project</Button>} /> :
          <div className="project-list">{live.slice(0, 4).map(p => <button className="project-row" key={p.id} onClick={() => { select(p.id); navigate('guild') }}>
            <span className="row-icon"><FolderKanban size={19} /></span><span className="row-main"><strong>{p.name}</strong><small>{p.guild.name}</small></span><ArrowUpRight size={16} /></button>)}</div>}
      </Panel>
      <Panel className="status-panel"><div className="panel-heading"><div><div className="eyebrow">SYSTEM</div><h2>Workspace status</h2></div></div>
        <div className="status-list"><StatusRow icon={Cpu} title="Rust core" detail="WebAssembly initialized" />
          <StatusRow icon={Database} title="Local storage" detail="IndexedDB connected" /><OfflineStatus /></div>
        <div className="status-foot"><Clock3 size={14} /> Changes are saved on this device</div>
      </Panel>
    </div>
    <div className="workspace-footer"><span>STRAWBERRY NEXUS</span><span>Local workspace · Foundation</span></div>
  </div>
}
function StatusRow({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail: string }) {
  return <div className="status-row"><span className="status-icon"><Icon size={17} /></span><span className="row-main"><strong>{title}</strong><small>{detail}</small></span><Check className="status-check" size={15} /></div>
}
function OfflineStatus() {
  const [state, setState] = useState('Available in production build')
  useEffect(() => {
    if (!import.meta.env.PROD) return
    if (!('serviceWorker' in navigator)) { setState('Unavailable in this browser'); return }
    let mounted = true
    setState('Installation pending')
    void navigator.serviceWorker.ready.then(() => { if (mounted) setState('Ready for offline use') })
    return () => { mounted = false }
  }, [])
  return <div className="status-row"><span className="status-icon"><WifiOff size={17} /></span><span className="row-main"><strong>Offline shell</strong><small>{state}</small></span>
    <Tooltip label="Offline caching installs on the first production visit"><span className="status-info" tabIndex={0}>Info</span></Tooltip></div>
}
