import { AsyncForm, Field, Modal } from './ui'
import { useWorkspace } from '../lib/workspace'
import { core } from '../lib/core'
import { newId } from '../lib/projects'
import type { Availability, Build, Player, Project, Provenance, SourceKind } from '../lib/models'

const split = (value: FormDataEntryValue | null) => String(value ?? '').split(',').map(v => v.trim()).filter(Boolean)
const text = (data: FormData, key: string) => String(data.get(key) ?? '').trim()
function provenance(data: FormData): Provenance {
  return { kind: text(data, 'source') as SourceKind, note: text(data, 'sourceNote'), recordedAt: new Date().toISOString() }
}
export function SourceFields() {
  return <>
    <Field label="Information source"><select name="source" defaultValue="manual">
      <option value="manual">Manually entered</option><option value="imported">Imported</option>
      <option value="calculated">Calculated</option><option value="observed">Observed</option>
    </select></Field>
    <Field label="Source details"><input name="sourceNote" maxLength={4096} placeholder="Describe the source or calculation" /></Field>
  </>
}
export function RoleFields({ project, selected }: { project: Project; selected: string[] }) {
  return <fieldset className="role-options"><legend>Roles</legend>
    {project.guild.roles.length ? project.guild.roles.map(r => <label key={r.id}><input type="checkbox" name="roles" value={r.id} defaultChecked={selected.includes(r.id)} />{r.name}</label>) : <span>No guild roles defined.</span>}
  </fieldset>
}
export function PlayerEditor({ player, close }: { player?: Player; close: () => void }) {
  const { active, execute } = useWorkspace()
  if (!active) return null
  return <Modal title={player ? 'Edit player' : 'Register player'} description="Enter only information you have. Names may be shared by different players." onClose={close}>
    <AsyncForm submitLabel={player ? 'Save player' : 'Add player'} onClose={close} onSubmit={async data => {
      const displayName = text(data, 'name')
      const nicknames = split(data.get('nicknames'))
      const matches = core.duplicates(active, [displayName, ...nicknames], player?.id ?? null)
      if (matches.length && !window.confirm('A matching name or nickname already exists. Save this as a distinct player?')) return Promise.reject(new Error('Review the matching player names before saving.'))
      await execute({ type: 'put_player', player: {
        id: player?.id ?? newId(), displayName, nicknames, playstyle: text(data, 'playstyle'),
        weaponLabels: split(data.get('weapons')), tags: split(data.get('tags')),
        roleIds: data.getAll('roles').map(String), availability: text(data, 'availability') as Availability,
        notes: text(data, 'notes'), ratings: player?.ratings ?? [], activeBuildId: player?.activeBuildId ?? null,
        removed: player?.removed ?? false, source: provenance(data),
      } })
    }}>
      <Field label="Display name"><input name="name" required maxLength={256} defaultValue={player?.displayName} autoFocus /></Field>
      <Field label="Nicknames"><input name="nicknames" maxLength={4096} defaultValue={player?.nicknames?.join(', ')} placeholder="Comma-separated" /></Field>
      <RoleFields project={active} selected={player?.roleIds ?? []} />
      <Field label="Playstyle"><input name="playstyle" maxLength={256} defaultValue={player?.playstyle} /></Field>
      <Field label="Game weapon labels"><input name="weapons" maxLength={4096} defaultValue={player?.weaponLabels?.join(', ')} placeholder="User-provided labels, comma-separated" /></Field>
      <Field label="Availability"><select name="availability" defaultValue={player?.availability ?? 'unknown'}>
        <option value="unknown">Unknown</option><option value="available">Available</option><option value="unavailable">Unavailable</option>
      </select></Field>
      <Field label="Tags"><input name="tags" maxLength={4096} defaultValue={player?.tags?.join(', ')} placeholder="Comma-separated" /></Field>
      <Field label="Notes"><textarea name="notes" rows={3} maxLength={16000} defaultValue={player?.notes} /></Field>
      <SourceFields />
    </AsyncForm></Modal>
}
export function BuildEditor({ player, build, close }: { player: Player; build?: Build; close: () => void }) {
  const { active, execute } = useWorkspace()
  if (!active) return null
  return <Modal title={build ? 'Edit build' : 'Save a build'} description={'Build for ' + player.displayName} onClose={close}>
    <AsyncForm submitLabel="Save build" onClose={close} onSubmit={async data => {
      await execute({ type: 'put_build', build: { id: build?.id ?? newId(), playerId: player.id,
        name: text(data, 'name'), situation: text(data, 'situation'), weaponLabels: split(data.get('weapons')),
        roleIds: data.getAll('roles').map(String), notes: text(data, 'notes'), attributes: build?.attributes ?? {}, source: provenance(data) } })
    }}>
      <Field label="Build name"><input name="name" required maxLength={256} defaultValue={build?.name} /></Field>
      <Field label="Battle situation"><input name="situation" required maxLength={256} defaultValue={build?.situation} placeholder="User-defined situation" /></Field>
      <RoleFields project={active} selected={build?.roleIds ?? player.roleIds} />
      <Field label="Game weapon labels"><input name="weapons" maxLength={4096} defaultValue={build?.weaponLabels?.join(', ')} /></Field>
      <Field label="Notes"><textarea name="notes" rows={3} maxLength={16000} defaultValue={build?.notes} /></Field>
      <SourceFields />
    </AsyncForm></Modal>
}
export function ParticipationEditor({ player, close }: { player: Player; close: () => void }) {
  const { execute } = useWorkspace()
  return <Modal title="Record participation" description={'Participation for ' + player.displayName} onClose={close}>
    <AsyncForm submitLabel="Save record" onClose={close} onSubmit={async data => {
      await execute({ type: 'put_participation', record: { id: newId(), playerId: player.id,
        eventName: text(data, 'event'), occurredAt: text(data, 'date') + 'T00:00:00.000Z',
        status: text(data, 'status'), notes: text(data, 'notes'), source: provenance(data) } })
    }}>
      <Field label="Event name"><input name="event" required maxLength={256} /></Field>
      <Field label="Date"><input name="date" type="date" required /></Field>
      <Field label="Participation status"><input name="status" required maxLength={256} placeholder="Enter recorded status" /></Field>
      <Field label="Notes"><textarea name="notes" maxLength={16000} rows={3} /></Field>
      <SourceFields />
    </AsyncForm></Modal>
}
