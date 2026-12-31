import init, { validateProject, applyCommand, exportProjectJson, importProjectJson, findPlayerDuplicates, analyzeTeam, suggestTeam, analyticsReport } from '../wasm/nexus_core.js'
import type { AnalyticsFilter, Change, IntelligenceReport, Outcome, Project, Request, Suggestion, TeamAnalysis } from './models'

let initialization: Promise<void> | undefined
export function initializeCore(): Promise<void> {
  if (!initialization) {
    initialization = init().then(() => undefined).catch((error: unknown) => {
      initialization = undefined
      throw error
    })
  }
  return initialization
}
function unwrap<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Error(outcome.issues.map(issue => issue.message).join('; '))
  return outcome.value
}
export const core = {
  analytics: (project: Project, filter: AnalyticsFilter) => unwrap<IntelligenceReport>(analyticsReport(project, filter) as Outcome<IntelligenceReport>),
  analyzeTeam: (project: Project, id: string) => unwrap<TeamAnalysis>(analyzeTeam(project, id) as Outcome<TeamAnalysis>),
  suggestTeam: (project: Project, id: string, limit = 10) => unwrap<Suggestion[]>(suggestTeam(project, id, limit) as Outcome<Suggestion[]>),
  duplicates: (project: Project, names: string[], exclude: string | null = null) => unwrap<string[]>(findPlayerDuplicates(project, names, exclude) as Outcome<string[]>),
  validate: (project: Project) => unwrap<boolean>(validateProject(project) as Outcome<boolean>),
  apply: (project: Project, request: Request) => unwrap<Change>(applyCommand(project, request) as Outcome<Change>),
  exportJson: (project: Project) => unwrap<string>(exportProjectJson(project, new Date().toISOString()) as Outcome<string>),
  importJson: (json: string) => unwrap<Project>(importProjectJson(json) as Outcome<Project>),
}
