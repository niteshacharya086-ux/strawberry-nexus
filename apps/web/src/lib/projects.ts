import type { Command, Project, Request } from './models'

export const newId = () => crypto.randomUUID()
export function newProject(name: string, guildName: string): Project {
  const now = new Date().toISOString()
  return {
    id: newId(), guild: { id: newId(), name: guildName.trim(), description: '', roles: [], attributeDefinitions: [] },
    name: name.trim(), revision: 0, createdAt: now, updatedAt: now, archived: false,
    players: [], builds: [], teams: [], assignments: [], boards: [], strategies: [], replays: [], externalVideos: [],
    participation: [], assignmentHistory: [], changeHistory: [],
    reserves: [], teamTemplates: [],
    mapAssets: [], mapVersions: [],
  }
}
export function makeRequest(project: Project, command: Command): Request {
  return { commandId: newId(), projectId: project.id, expectedRevision: project.revision, timestamp: new Date().toISOString(), command }
}
export function downloadJson(name: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
