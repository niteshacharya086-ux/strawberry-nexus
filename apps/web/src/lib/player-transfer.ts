import { core } from './core'
import { makeRequest, newId } from './projects'
import type { AssignmentEvent, Command, Project, Provenance } from './models'

type ImportCommand = Extract<Command, { type: 'import_players' }>
const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()

/** Export only selected profiles and the records needed to interpret their references. */
export function exportPlayers(project: Project, ids: string[]): string {
  const selected = new Set(ids)
  const history = (project.assignmentHistory ?? []).filter(e => selected.has(e.playerId))
  const teams = new Set(history.map(e => e.teamId))
  const subset: Project = {
    ...project, name: 'Player profiles', guild: { ...project.guild, description: '' },
    players: project.players.filter(p => selected.has(p.id)),
    builds: project.builds.filter(b => selected.has(b.playerId)),
    participation: (project.participation ?? []).filter(p => selected.has(p.playerId)),
    assignmentHistory: history, teams: project.teams.filter(t => teams.has(t.id)),
    assignments: [], reserves: [], teamTemplates: [], boards: [], strategies: [], replays: [], externalVideos: [], mapAssets: [], mapVersions: [],
  }
  return JSON.stringify({ format: 'strawberry-nexus-players', version: 1, projectFile: JSON.parse(core.exportJson(subset)) }, null, 2)
}
export async function readPlayers(file: File): Promise<Project> {
  if (file.size > 16 * 1024 * 1024) throw new Error('Player files must be 16 MiB or smaller.')
  let envelope: unknown
  try { envelope = JSON.parse(await file.text()) } catch { throw new Error('The file is not valid JSON.') }
  if (!envelope || typeof envelope !== 'object' || !('format' in envelope) || !('version' in envelope) ||
    !('projectFile' in envelope) || envelope.format !== 'strawberry-nexus-players' || envelope.version !== 1) {
    throw new Error('Unsupported player export format or version.')
  }
  const project = core.importJson(JSON.stringify(envelope.projectFile))
  if (!project.players.length) throw new Error('The file contains no player profiles.')
  return project
}
/** Remap IDs on every import. Role and optional team references match by unique name. */
export function preparePlayers(source: Project, target: Project, includeHistory: boolean): ImportCommand {
  const players = structuredClone(source.players)
  const builds = structuredClone(source.builds)
  const participation = structuredClone(source.participation ?? [])
  const history: AssignmentEvent[] = includeHistory ? structuredClone(source.assignmentHistory ?? []) : []
  const playerIds = new Map(players.map(p => [p.id, newId()]))
  const buildIds = new Map(builds.map(b => [b.id, newId()]))
  const commands = new Map<string, string>()
  function match<T extends { id: string; name: string }>(id: string, from: T[], to: T[], kind: string) {
    const name = from.find(item => item.id === id)?.name
    const matches = name ? to.filter(item => normalized(item.name) === normalized(name)) : []
    if (matches.length !== 1) throw new Error('Cannot match ' + kind + ' "' + (name ?? id) + '" uniquely in this project.')
    return matches[0].id
  }
  function mapped(map: Map<string, string>, id: string) {
    const value = map.get(id)
    if (!value) throw new Error('The player export contains an unresolved reference.')
    return value
  }
  const role = (id: string) => match(id, source.guild.roles, target.guild.roles, 'role')
  function imported(original?: Provenance | null): Provenance {
    return { kind: 'imported', recordedAt: new Date().toISOString(),
      note: original ? ('Original ' + original.kind + ' at ' + original.recordedAt + ': ' + original.note).slice(0, 4096) : 'Player JSON import' }
  }
  for (const p of players) {
    p.id = mapped(playerIds, p.id)
    p.roleIds = p.roleIds.map(role)
    p.ratings = p.ratings.map(r => ({ ...r, roleId: role(r.roleId) }))
    p.activeBuildId = p.activeBuildId ? mapped(buildIds, p.activeBuildId) : null
    p.sourceHistory = [...(p.sourceHistory ?? []), ...(p.source ? [p.source] : [])]
    p.source = imported(p.source)
  }
  for (const b of builds) {
    b.id = mapped(buildIds, b.id)
    b.playerId = mapped(playerIds, b.playerId)
    b.roleIds = b.roleIds.map(role)
    // Numeric attributes require matching definitions and versions in the target.
    for (const [key, value] of Object.entries(b.attributes)) {
      const a = source.guild.attributeDefinitions.find(d => d.key === key)
      const t = target.guild.attributeDefinitions.find(d => d.key === key)
      if (!a || !t || a.version !== t.version || a.min !== t.min || a.max !== t.max || value.definitionVersion !== t.version) {
        throw new Error('Build attribute definition "' + key + '" does not match the target project.')
      }
    }
    b.sourceHistory = [...(b.sourceHistory ?? []), ...(b.source ? [b.source] : [])]
    b.source = imported(b.source)
  }
  for (const p of participation) { p.id = newId(); p.playerId = mapped(playerIds, p.playerId); p.source = imported(p.source) }
  for (const e of history) {
    e.playerId = mapped(playerIds, e.playerId)
    e.teamId = match(e.teamId, source.teams, target.teams, 'team')
    e.buildId = e.buildId ? mapped(buildIds, e.buildId) : null
    if (!commands.has(e.commandId)) commands.set(e.commandId, newId())
    e.commandId = commands.get(e.commandId) ?? newId()
  }
  const command: ImportCommand = { type: 'import_players', players, builds, participation, history }
  core.apply(target, makeRequest(target, command))
  return command
}
