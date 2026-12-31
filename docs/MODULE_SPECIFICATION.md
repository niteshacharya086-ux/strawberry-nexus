# Module specification

## Shared contracts

Every entity has a stable UUID. Commands carry a command ID, project ID, expected revision and a typed payload. The core returns either a successful change set with a new revision or structured issues with field paths and codes. A failed command leaves the document unchanged. Time and IDs are supplied by the host. Undo and redo operate on bounded inverse commands within the editing session.

## Product modules

### 1 Dashboard
Show project summaries, roster counts, recent edits, unassigned players and upcoming planned phases. Derive counts from the active project. Empty projects show a creation path. Navigation opens the relevant record. The dashboard never invents activity when no event exists.

### 2 Guild Management
Create and edit a guild profile with name, description and role vocabulary. A project belongs to one guild. Archive projects without deleting them. Validate nonempty names and preserve IDs on rename. V1 has no account or membership authentication.

### 3 Player Intelligence
Maintain player display names, optional notes, availability and manually entered role ratings. Search and filter locally. Display rating source and last review date. Missing ratings remain unknown. Text/CSV import previews rows and duplicate candidates before a command applies them.

### 4 Player Build Management
Store named build presets with role tags, configurable attributes and notes. A player can reference multiple builds and select one for a team assignment. Validate attribute ranges against a versioned definition. Removing an in-use build requires reassignment or explicit detachment. No game asset catalog is assumed.

### 5 Team Composition Engine
Create teams with capacity and desired role counts. Evaluate candidate assignments with a deterministic weighted score for coverage, availability and balance. Return component scores and unmet requirements. Suggestions are previews until accepted. Enforce one active team per player within a composition. Tie-break by stable ID. Scores are planning heuristics, not predictions of performance.

### 6 Tactical Map Engine
Create boards with image or blank backgrounds, ordered layers, player markers, labels, strokes and simple shapes. Support select, move, resize, lock, hide, pan, zoom and undo. Persist normalized world coordinates. Hit testing runs in world space and returns topmost visible unlocked elements. Locked elements may be selected in the list for inspection. Commit a drag as one command.

### 7 Battle Phase Manager
Model an ordered list of planning phases with titles, estimated durations, objectives and board references. Reorder phases and duplicate a phase with new IDs. Optional transition notes describe expected changes. Validate references and positive durations. Deleting a board requires resolving phase references.

### 8 Replay and Video Room
Import a local video Blob, display browser playback controls and attach timestamped notes and board references. Seeking is approximate to browser decoding behavior. Persist annotation times in seconds, validate against known duration and keep playback state transient. Unsupported codecs show a clear message. V1 does not record, stream or analyze video automatically.

### 9 Analytics and Reporting
Compute roster coverage, assignment balance, phase duration and annotation counts from a project snapshot. Include input revision and calculation version in reports. Show missing data explicitly. Export a readable JSON report and printable view. Recompute after relevant edits and keep calculations deterministic.

### 10 File and Project Manager
List, create, duplicate, archive and restore projects. Import JSON or a complete archive through validation and preview. Restore into a new project by default. Export selected assets with clear size estimates. Recovery snapshots are retained within a bounded policy. Permanent deletion requires explicit confirmation.

### 11 Settings
Manage theme, reduced motion, default units, autosave display and local storage information. Separate device preferences from project settings. Reset preferences without altering projects. Explain browser storage limits and backup options.

## Rust crate responsibilities

| Crate | Responsibility |
| --- | --- |
| shared_types | IDs, revisions, coordinates, error codes and common enums |
| domain | Serializable records and relationships |
| player_engine | Player and build operations |
| team_engine | Assignment constraints and composition scoring |
| strategy_engine | Project, guild and strategy orchestration |
| map_engine | Geometry, hit tests and layer operations |
| battle_engine | Phase ordering and reference rules |
| analytics_engine | Pure derived metrics and report data |
| validation | Structural limits and cross-record validation |
| core | Command dispatch, history integration and WASM adapter |

## WASM contract

Use wasm-bindgen with a small asynchronous TypeScript initialization wrapper. Expose validateProject, applyCommand, evaluateComposition, hitTest and computeReport. Serialize structured values at command boundaries. Batch hit tests where practical. Do not transfer video frames or blobs into Rust. Convert Rust errors to a discriminated TypeScript result. Provide native test entry points and shared fixtures.

## Frontend composition

Feature components use typed selectors and command dispatch. The renderer receives a board snapshot, viewport transform and transient overlay. The persistence adapter exposes load, save, list, snapshot and restore operations. Browser-dependent failures remain distinct from domain errors. Canvas controls have equivalent keyboard and inspector actions.

## Boundary details

The proposed TypeScript result is `{ ok: true, value: T }` or `{ ok: false, issues: { code: string, path: string, message: string }[] }`. The adapter owns conversion from the wasm-bindgen representation and catches initialization failures. Version the boundary independently of the file format. Start with JSON-compatible values through serde-wasm-bindgen and measure conversion overhead. Keep a single initialization promise. Reject commands until initialization finishes. Browser IDs and timestamps enter as explicit inputs.

A command returns the next project and changed entity IDs. The UI owns the current selection. For continuous dragging, compute a visual preview in screen space and send one world-space command on release. Geometry conversion uses an explicit viewport transform and its inverse. Fit, zoom and device pixel ratio must not change stored coordinates.

## Composition scoring proposal

Normalize coverage, availability and balance components to [0,1]. Coverage is fulfilled desired role slots divided by requested slots, capped per role. Availability is the fraction of assigned players marked available. Balance measures the normalized deviation of team sizes from their capacity-adjusted target. Use provisional weights 0.5, 0.3 and 0.2 respectively. Report each component and missing inputs. If a denominator is zero, mark that component unavailable and renormalize weights over available components. Suggestions use deterministic greedy assignment with stable ID tie breaks and remain editable. Compare against hand-calculated fixtures before changing the algorithm.

## Replay relationships

A replay annotation contains an ID, time in seconds, text and optional board and phase IDs. A video asset is read through an object URL. Seek to the requested time and display the actual playback position. A deleted or missing asset leaves annotations available with a missing-media indicator.