import type { AnalyticsFilter, IntelligenceReport } from './models'

/** Quote CSV cells and neutralize spreadsheet formula prefixes in user-entered text. */
export function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value)
  if (/^[\s]*[=+@-]/.test(text) && typeof value !== 'number') text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}
export function analyticsCsv(report: IntelligenceReport, filter: AnalyticsFilter): string {
  const rows: unknown[][] = [['category', 'key', 'label', 'value', 'basis', 'timestamp', 'details']]
  const add = (category: string, key: string, label: string, value: unknown, basis: string, timestamp = '', details: unknown = '') => {
    rows.push([category, key, label, value, basis, timestamp, typeof details === 'string' ? details : JSON.stringify(details)])
  }
  add('metadata', 'revision', 'Project revision', report.revision, 'recorded')
  add('metadata', 'filter', 'Applied filters', '', 'recorded', '', filter)
  for (const key of ['players', 'activeAssignments', 'reserves', 'missingRoles', 'missingLoadoutLabels'] as const)
    add('summary', key, key, report[key], 'calculated')
  for (const key of ['participationStatus', 'participationSources', 'participationByPlayer', 'teams', 'roles', 'loadoutLabels',
    'availability', 'profileSources', 'preparation'] as const)
    for (const row of report[key]) add(key, row.key, row.label, row.count, 'calculated')
  for (const r of report.participation) add('participationRecord', r.id, r.eventName, '', 'recorded', r.occurredAt, r)
  for (const r of report.assignments) add('assignmentHistory', r.commandId, r.assigned ? 'assigned' : 'removed', '', 'recorded', r.timestamp, r)
  for (const r of report.history) add(r.kind + 'History', r.entityId, r.entityName, '', 'recorded', r.timestamp, r)
  for (const p of report.phases) add('phase', p.id, p.name, p.players, 'calculated', '', p)
  for (const d of report.phaseComparison ?? []) add('phaseComparison', d.playerId, 'Changed placement', '', 'calculated', '', d)
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}
export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
