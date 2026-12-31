export type Id = string
export type Availability = 'available' | 'unavailable' | 'unknown'
export type SourceKind = 'manual' | 'imported' | 'calculated' | 'observed'
export interface Provenance { kind: SourceKind; recordedAt: string; note: string }
export interface Role { id: Id; name: string }
export interface AttributeDefinition { key: string; version: number; min: number; max: number }
export interface Guild { id: Id; name: string; description: string; roles: Role[]; attributeDefinitions: AttributeDefinition[] }
export interface Player {
  id: Id; displayName: string; roleIds: Id[]; availability: Availability; notes: string
  ratings: { roleId: Id; value: number; source: string; reviewedAt: string | null }[]
  nicknames?: string[]; playstyle?: string; weaponLabels?: string[]; tags?: string[]
  source?: Provenance | null; activeBuildId?: Id | null; removed?: boolean
  sourceHistory?: Provenance[]
}
export interface Build {
  id: Id; playerId: Id; name: string; roleIds: Id[]; notes: string
  attributes: Record<string, { definitionVersion: number; value: number }>
  situation?: string; weaponLabels?: string[]; source?: Provenance | null
  sourceHistory?: Provenance[]
}
export interface Participation { id: Id; playerId: Id; eventName: string; occurredAt: string; status: string; notes: string; source: Provenance | null }
export interface AssignmentEvent { commandId: Id; playerId: Id; teamId: Id; buildId: Id | null; assigned: boolean; timestamp: string; reserve?: boolean }
export type HistorySnapshot = { kind: 'build'; record: Build } | { kind: 'strategy'; record: Strategy }
export interface HistoryEvent { commandId: Id; entityId: Id; entityName: string; kind: 'build' | 'strategy'; action: 'created' | 'updated' | 'removed'; timestamp: string; ownerId: Id | null; before?: HistorySnapshot | null; after?: HistorySnapshot | null }
export type BulkAction = { type: 'availability'; value: Availability } | { type: 'remove' | 'restore' } | { type: 'add_tag'; tag: string }
export interface RoleTarget { roleId: Id; count: number }
export interface CompositionRules {
  roleWeight: number; availabilityWeight: number; weaponWeight: number; allowUnknown: boolean
  weaponTargets: { label: string; count: number }[]
}
export interface Team { id: Id; name: string; capacity: number; desiredRoles: RoleTarget[]; rules?: CompositionRules }
export interface TeamTemplate { id: Id; name: string; capacity: number; desiredRoles: RoleTarget[]; rules: CompositionRules }
export interface Assignment { teamId: Id; playerId: Id; buildId: Id | null }
export interface Placement extends Assignment { reserve: boolean }
export interface TeamAnalysis {
  teamId: Id; size: number; capacity: number; reserves: number; roles: RoleTarget[]; missingRoles: RoleTarget[]
  weapons: { label: string; count: number; target: number }[]
  issues: { code: string; playerId: Id | null; message: string }[]; score: number | null
}
export interface Suggestion { playerId: Id; buildId: Id | null; matchedRoleIds: Id[]; reason: string }
export interface Point { x: number; y: number }
export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }
export type Element = { id: Id; transform?: Affine | null; groupId?: Id | null; locked?: boolean } & (
  | { type: 'marker'; playerId: Id; position: Point }
  | { type: 'team_marker'; teamId: Id; position: Point }
  | { type: 'icon'; assetId: Id; position: Point }
  | { type: 'arrow'; start: Point; end: Point }
  | { type: 'text'; text: string; position: Point }
  | { type: 'stroke'; points: Point[]; width: number }
  | { type: 'shape'; shape: 'rectangle' | 'ellipse' | 'line'; start: Point; end: Point }
)
export interface MapSettings { gridSize: number; showGrid: boolean; snap: boolean; backgroundColor: string }
export interface Board { id: Id; name: string; width: number; height: number; backgroundAssetId: Id | null; layers: { id: Id; name: string; visible: boolean; locked: boolean; elements: Element[] }[]; settings?: MapSettings; groups?: { id: Id; name: string }[]; isTemplate?: boolean }
export interface MapAsset { id: Id; name: string; mime: string; width: number; height: number; bytes: number }
export interface MapVersion { id: Id; boardId: Id; name: string; createdAt: string; board: Board }
export interface MapConfiguration { boardId: Id; versionId: Id | null }
export interface PhaseTeam { teamId: Id; players: { playerId: Id; buildId: Id | null }[] }
export type Preparation = 'unknown' | 'draft' | 'preparing' | 'ready'
export interface Phase { id: Id; name: string; durationSeconds: number; objectives: string[]; boardIds: Id[]; notes: string; mapConfigurations?: MapConfiguration[]; teams?: PhaseTeam[]; instructions?: string; preparation?: Preparation }
export interface Strategy { id: Id; name: string; phases: Phase[] }
export interface Annotation { id: Id; timeSeconds: number; text: string; boardId: Id | null; phaseId: Id | null; kind?: 'note' | 'bookmark'; screenshotReference?: string | null }
export interface Replay { id: Id; name: string; assetId: Id; durationSeconds: number; annotations: Annotation[] }
export interface ExternalVideo { id: Id; name: string; location: string }
export interface Project {
  id: Id; guild: Guild; name: string; revision: number; createdAt: string; updatedAt: string; archived: boolean
  players: Player[]; builds: Build[]; teams: Team[]; assignments: Assignment[]
  boards: Board[]; strategies: Strategy[]; replays: Replay[]
  externalVideos?: ExternalVideo[]
  participation?: Participation[]; assignmentHistory?: AssignmentEvent[]
  changeHistory?: HistoryEvent[]
  reserves?: Assignment[]; teamTemplates?: TeamTemplate[]
  mapAssets?: MapAsset[]; mapVersions?: MapVersion[]
}
export interface Score { coverage: number | null; availability: number | null; balance: number | null; total: number | null }
export interface Report { revision: number; calculationVersion: number; playerCount: number; assignedCount: number; unassignedCount: number; phaseSeconds: number; annotationCount: number; composition: Score }
export interface AnalyticsFilter { from: string | null; to: string | null; playerId: Id | null; teamId: Id | null; strategyId: Id | null; phaseA: Id | null; phaseB: Id | null }
export interface Count { key: string; label: string; count: number }
export interface PhaseSummary { id: Id; strategyId: Id; name: string; preparation: Preparation; durationSeconds: number; players: number; teams: number; maps: number; mapConfigurations: MapConfiguration[]; instructions: string; objectives: string[]; notes: string }
export interface PhaseDelta { playerId: Id; beforeTeamId: Id | null; afterTeamId: Id | null; beforeBuildId: Id | null; afterBuildId: Id | null }
export interface IntelligenceReport {
  revision: number; calculationVersion: number; players: number; activeAssignments: number; reserves: number
  missingRoles: number; missingLoadoutLabels: number
  participationStatus: Count[]; participationSources: Count[]; participationByPlayer: Count[]
  teams: Count[]; roles: Count[]; loadoutLabels: Count[]; availability: Count[]; profileSources: Count[]
  preparation: Count[]; phases: PhaseSummary[]; phaseComparison: PhaseDelta[] | null; comparisonPhases: PhaseSummary[] | null
  participation: Participation[]; assignments: AssignmentEvent[]; history: HistoryEvent[]
}
export type Command =
  | { type: 'rename'; name: string }
  | { type: 'update_guild'; guild: Guild }
  | { type: 'set_archived'; archived: boolean }
  | { type: 'put_player'; player: Player }
  | { type: 'put_build'; build: Build }
  | { type: 'remove_build'; id: Id; detach: boolean }
  | { type: 'bulk_players'; playerIds: Id[]; action: BulkAction }
  | { type: 'put_participation'; record: Participation }
  | { type: 'import_players'; players: Player[]; builds: Build[]; participation: Participation[]; history: AssignmentEvent[] }
  | { type: 'put_team'; team: Team }
  | { type: 'put_team_template'; template: TeamTemplate }
  | { type: 'remove_team_template'; id: Id }
  | { type: 'place_players'; placements: Placement[]; confirmMoves: boolean }
  | { type: 'put_board'; board: Board }
  | { type: 'put_map_asset'; asset: MapAsset }
  | { type: 'put_board_asset'; asset: MapAsset; board: Board }
  | { type: 'save_map_version'; id: Id; boardId: Id; name: string }
  | { type: 'remove_map_version'; id: Id }
  | { type: 'put_phase'; strategyId: Id; phase: Phase }
  | { type: 'put_strategy'; strategy: Strategy }
  | { type: 'move_phase'; strategyId: Id; phaseId: Id; index: number }
  | { type: 'duplicate_phase'; strategyId: Id; phaseId: Id; newId: Id }
  | { type: 'remove_phase'; strategyId: Id; phaseId: Id }
  | { type: 'remove_strategy'; id: Id }
  | { type: 'remove_replay'; id: Id }
  | { type: 'put_replay'; replay: Replay }
  | { type: 'assign'; assignment: Assignment }
  | { type: 'unassign'; playerId: Id }
  | { type: 'put_external_video'; video: ExternalVideo }
export interface Request { commandId: Id; projectId: Id; expectedRevision: number; timestamp: string; command: Command }
export interface Change { commandId: Id; project: Project; changedIds: Id[] }
export interface Issue { code: string; path: string; message: string }
export type Outcome<T> = { ok: true; value: T } | { ok: false; issues: Issue[] }
