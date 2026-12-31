import { useEffect, useRef, useState } from 'react'
import { Menu, X, Search, ChevronRight, HardDrive, ChevronDown, PanelLeft } from 'lucide-react'
import { BerryMark, currentPage, navigation, type Page } from './components/navigation'
import { WorkspaceDialog, type DialogKind } from './components/dialogs'
import { Loading, Toasts, Button } from './components/ui'
import { useWorkspace } from './lib/workspace'
import { core } from './lib/core'
import { downloadJson } from './lib/projects'
import { Dashboard } from './pages/dashboard'
import { ModulePage } from './pages/modules'

export function App() {
  const { status, error, projects, active, select, reducedMotion, saveStatus, draft, pendingCount, retrySave, discardDraft, notify } = useWorkspace()
  const [page, setPage] = useState<Page>(currentPage)
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const [menu, setMenu] = useState(false)
  const main = useRef<HTMLElement>(null)
  const sidebar = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const current = navigation.find(n => n.id === page) ?? navigation[0]
  useEffect(() => {
    if (!draft) return
    const onUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [draft])
  useEffect(() => {
    if (!menu) return
    const panel = sidebar.current
    if (!panel) return
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]'))
    controls()[0]?.focus()
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = controls()
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', trap)
    const media = window.matchMedia('(max-width: 800px)')
    const onResize = () => { if (!media.matches) setMenu(false) }
    media.addEventListener('change', onResize)
    return () => {
      document.removeEventListener('keydown', trap)
      media.removeEventListener('change', onResize)
      menuButton.current?.focus()
    }
  }, [menu])
  useEffect(() => {
    const onHash = () => { setPage(currentPage()); setMenu(false); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && status === 'ready') {
        event.preventDefault(); setDialog(d => d ? null : 'palette')
      }
      if (event.key === 'Escape') setMenu(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [status])
  return <div className={'app-shell' + (reducedMotion ? ' reduced-motion' : '')}>
    <a href="#main-content" className="skip-link" onClick={e => { e.preventDefault(); main.current?.focus() }}>Skip to content</a>
    {menu && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside ref={sidebar} className={'sidebar' + (menu ? ' sidebar-open' : '')} aria-label="Workspace navigation">
      <div className="brand"><span className="brand-mark"><BerryMark /></span><span className="brand-text"><strong>STRAWBERRY</strong><small>NEXUS</small></span>
        <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMenu(false)}><X size={19} /></button></div>
      <div className="sidebar-rule" />
      <nav aria-label="Main navigation" className="side-nav">
        {['Workspace', 'Planning', 'Management'].map(group => <div className="nav-group" key={group}>
          <div className="nav-label">{group}</div>
          {navigation.filter(n => n.group === group).map(n => <a key={n.id} href={'#/' + n.id}
            aria-current={page === n.id ? 'page' : undefined} className={'nav-item' + (page === n.id ? ' selected' : '')} onClick={() => setMenu(false)}>
            <n.icon size={19} strokeWidth={1.7} aria-hidden="true" /><span>{n.label}</span>{page === n.id && <i />}</a>)}
        </div>)}
      </nav>
      <div className="sidebar-bottom"><div className="local-profile"><span className="profile-icon"><HardDrive size={20} /></span>
        <span className="row-main"><strong>Local workspace</strong><small>On this device</small></span><span className="profile-dot" /></div></div>
    </aside>
    <div className="app-body">
      <header className="topbar">
        <button ref={menuButton} className="icon-button menu-button" aria-label="Open navigation" aria-expanded={menu} onClick={() => setMenu(true)}><Menu size={21} /></button>
        <div className="breadcrumbs"><PanelLeft size={17} className="crumb-icon" /><span>{current.group}</span><ChevronRight size={14} /><strong>{current.label}</strong></div>
        <div className="topbar-actions">
          {projects.length > 0 && <label className="project-select"><span className="sr-only">Active project</span>
            <select value={active?.id ?? ''} onChange={e => select(e.target.value)}>
              <option value="" disabled>Select project</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}{p.archived ? ' (archived)' : ''}</option>)}
            </select><ChevronDown size={14} /></label>}
          <span className={'local-badge save-' + saveStatus} role="status"><i /> {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'failed' ? 'Save failed' : 'Saved locally'}</span>
          <button className="quick-button" onClick={() => setDialog('palette')} aria-label="Quick navigation" disabled={status !== 'ready'}>
            <Search size={17} /><span>Navigate</span><kbd>⌘ / Ctrl K</kbd></button>
        </div>
      </header>
      <main id="main-content" ref={main} tabIndex={-1} className="main-content">
        {pendingCount > 0 && page !== 'files' && <div className="data-warning" role="status">
          <strong>Recovery records need review.</strong> An interrupted save is available in File Manager.
          <div className="inline-actions"><Button onClick={() => { window.location.hash = '/files' }}>Review recovery</Button></div>
        </div>}
        {draft && <div className="data-warning" role="alert"><strong>Changes are unsaved.</strong> Your draft is in memory. Export it before leaving or resolve the save conflict.
          <div className="inline-actions">
            <Button onClick={() => void retrySave().catch((e: unknown) => notify(e instanceof Error ? e.message : 'Retry failed', 'error'))}>Retry save</Button>
            <Button onClick={() => { try { downloadJson('nexus-unsaved.json', core.exportJson(draft.project)) } catch (e) { notify(e instanceof Error ? e.message : 'Export failed', 'error') } }}>Export draft</Button>
            <Button onClick={() => { if (window.confirm('Discard the unsaved draft and reload the workspace?')) void discardDraft().catch((e: unknown) => notify(e instanceof Error ? e.message : 'Discard failed', 'error')) }}>Discard draft</Button>
          </div></div>}
        {status === 'loading' ? <Loading /> : status === 'error' ? <div className="state-screen" role="alert"><h2>Workspace could not open</h2><p>{error}</p><Button onClick={() => window.location.reload()}>Retry</Button></div> :
          <div className="page-container" key={page}>{page === 'dashboard' ? <Dashboard onCreate={() => setDialog('project')} /> : <ModulePage page={page} open={setDialog} />}</div>}
      </main>
    </div>
    {dialog && status === 'ready' && <WorkspaceDialog key={dialog} kind={dialog} close={() => setDialog(null)} />}
    <Toasts />
  </div>
}
