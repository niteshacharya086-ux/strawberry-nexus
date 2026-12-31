import { useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { AsyncForm, Field, Modal } from './ui'
import { navigation, navigate, type Page } from './navigation'
import { useWorkspace } from '../lib/workspace'
import { newId } from '../lib/projects'
export type DialogKind = 'project' | 'team' | 'guild' | 'role' | 'assign' | 'palette'

export function WorkspaceDialog({ kind, close }: { kind: DialogKind; close: () => void }) {
  const { active, create, execute } = useWorkspace()
  if (kind === 'palette') return <Palette close={close} />
  if (kind === 'project') return <Modal title="Create project" description="Start a local workspace for your guild." onClose={close}>
    <AsyncForm submitLabel="Create project" onClose={close} onSubmit={async data => { await create(String(data.get('name')), String(data.get('guild'))); navigate('dashboard') }}>
      <Field label="Project name"><input name="name" required maxLength={256} autoFocus placeholder="Enter project name" /></Field>
      <Field label="Guild name"><input name="guild" required maxLength={256} placeholder="Enter guild name" /></Field>
    </AsyncForm></Modal>
  if (!active) return <Modal title="Project required" description="Create or select a project first." onClose={close}>
    <button className="button button-primary" onClick={close}>Close</button></Modal>
  if (kind === 'team') return <Modal title="Create team" description="Define a team capacity and optional role targets." onClose={close}>
    <AsyncForm submitLabel="Create team" onClose={close} onSubmit={async data => {
      const desiredRoles = active.guild.roles.map(r => ({ roleId: r.id, count: Number(data.get('role-' + r.id) ?? 0) })).filter(r => r.count > 0)
      await execute({ type: 'put_team', team: { id: newId(), name: String(data.get('name')).trim(), capacity: Number(data.get('capacity')), desiredRoles } })
    }}>
      <Field label="Team name"><input name="name" required maxLength={256} autoFocus /></Field>
      <Field label="Capacity"><input name="capacity" type="number" required min={1} max={1000} defaultValue={5} /></Field>
      {active.guild.roles.map(r => <Field key={r.id} label={'Desired ' + r.name + ' slots'}><input name={'role-' + r.id} type="number" min={0} max={1000} defaultValue={0} /></Field>)}
    </AsyncForm></Modal>
  if (kind === 'guild') return <Modal title="Edit guild" onClose={close}>
    <AsyncForm submitLabel="Save guild" onClose={close} onSubmit={async data => {
      await execute({ type: 'update_guild', guild: { ...active.guild, name: String(data.get('name')).trim(), description: String(data.get('description')).trim() } })
    }}><Field label="Guild name"><input name="name" required maxLength={256} defaultValue={active.guild.name} /></Field>
      <Field label="Description"><textarea name="description" rows={3} maxLength={16000} defaultValue={active.guild.description} /></Field>
    </AsyncForm></Modal>
  if (kind === 'role') return <Modal title="Add role" description="Define a role used in your guild roster." onClose={close}>
    <AsyncForm submitLabel="Add role" onClose={close} onSubmit={async data => {
      await execute({ type: 'update_guild', guild: { ...active.guild, roles: [...active.guild.roles, { id: newId(), name: String(data.get('name')).trim() }] } })
    }}><Field label="Role name"><input name="name" required maxLength={256} autoFocus /></Field></AsyncForm></Modal>
  return <AssignDialog close={close} />
}
function AssignDialog({ close }: { close: () => void }) {
  const { active, execute } = useWorkspace()
  const [playerId, setPlayerId] = useState('')
  const [buildId, setBuildId] = useState('')
  if (!active) return null
  const players = active.players.filter(p => !p.removed)
  const selected = players.find(p => p.id === playerId) ?? players[0]
  const chosenBuild = playerId ? buildId : selected?.activeBuildId ?? ''
  return <Modal title="Assign player" description="Move a player into a team." onClose={close}>
    <AsyncForm submitLabel="Assign player" onClose={close} onSubmit={async data => {
      await execute({ type: 'assign', assignment: { playerId: String(data.get('player')), teamId: String(data.get('team')), buildId: String(data.get('build') || '') || null } })
    }}>
      <Field label="Player"><select name="player" required value={selected?.id ?? ''} onChange={e => {
        setPlayerId(e.target.value); setBuildId(players.find(p => p.id === e.target.value)?.activeBuildId ?? '')
      }}>{players.map(p => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></Field>
      <Field label="Build"><select name="build" value={chosenBuild} onChange={e => { setPlayerId(selected?.id ?? ''); setBuildId(e.target.value) }}>
        <option value="">No build</option>{active.builds.filter(b => b.playerId === selected?.id).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
      <Field label="Team"><select name="team" required>{active.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
    </AsyncForm></Modal>
}
function Palette({ close }: { close: () => void }) {
  const [query, setQuery] = useState('')
  const go = (page: Page) => { navigate(page); close() }
  return <Modal title="Quick navigation" description="Jump to a workspace page." onClose={close}>
    <div className="palette-search"><Search size={17} /><input aria-label="Search pages" autoFocus placeholder="Search pages…" value={query} onChange={e => setQuery(e.target.value)} /></div>
    <div className="palette-list">{navigation.filter(n => n.label.toLowerCase().includes(query.toLowerCase())).map(n => <button key={n.id} onClick={() => go(n.id)}><n.icon size={17} />{n.label}<ArrowRight size={15} /></button>)}
      {!navigation.some(n => n.label.toLowerCase().includes(query.toLowerCase())) && <p>No matching pages.</p>}</div>
  </Modal>
}
