import { describe, expect, it } from 'vitest'
import { analyticsCsv, csvCell } from '../src/lib/analytics-export'
import type { AnalyticsFilter, IntelligenceReport } from '../src/lib/models'

describe('analytics exports', () => {
  it('escapes CSV and protects user-entered spreadsheet cells', () => {
    expect(csvCell('a,"b"\nc')).toBe('"a,""b""\nc"')
    expect(csvCell(' =1+1')).toBe('"\' =1+1"')
    expect(csvCell(-2)).toBe('"-2"')
  })
  it('exports calculated counts and recorded events with their basis', () => {
    const report: IntelligenceReport = {
      revision: 3, calculationVersion: 1, players: 2, activeAssignments: 1, reserves: 0, missingRoles: 1, missingLoadoutLabels: 0,
      participationStatus: [{ key: 'Attended', label: 'Attended', count: 1 }], participationSources: [], participationByPlayer: [],
      teams: [], roles: [], loadoutLabels: [], availability: [], profileSources: [], preparation: [], phases: [], phaseComparison: null, comparisonPhases: null,
      participation: [{ id: 'r', playerId: 'p', eventName: 'Session', occurredAt: '2026-01-01T00:00:00Z', status: 'Attended', notes: '', source: null }],
      assignments: [], history: [],
    }
    const filter: AnalyticsFilter = { from: null, to: null, playerId: null, teamId: null, strategyId: null, phaseA: null, phaseB: null }
    const csv = analyticsCsv(report, filter)
    expect(csv).toContain('"participationStatus","Attended","Attended","1","calculated"')
    expect(csv).toContain('"participationRecord","r","Session","","recorded"')
  })
})
