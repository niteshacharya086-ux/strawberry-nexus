# Rust foundation

## Workspace

The ten crates use a directed dependency graph. shared_types owns identifiers, coordinates and errors. domain defines serializable records. The player, team, strategy, map and battle engines operate on domain records. validation checks the complete project. analytics_engine derives reports from entered records. core coordinates validated commands and exposes the optional WASM interface.

Use `cargo doc --workspace --all-features --open` for Rust API documentation. Engine mutation functions are low-level operations. Use `nexus_core::apply` for atomic, validated edits.

## Command lifecycle

Construct a Request with a host-generated command ID, project ID, expected revision, UTC timestamp and tagged Command. Apply returns a Change containing a new project and changed IDs, or a typed Error. The input is unchanged on failure. Each successful command advances the revision. History stores bounded in-memory snapshots and undo/redo also advance the revision. The host owns durable storage and should reset history when switching projects.

IDs are canonical lowercase UUID strings. Timestamps accept UTC YYYY-MM-DDTHH:MM:SS with an optional fractional second and Z. Coordinates are normalized to [0, 1]. Ratings are optional manually entered values in [0, 1] with a source. Unknown availability remains unknown.

## WASM

Install the wasm32-unknown-unknown Rust target and run

```text
cargo build -p nexus-core --release --features wasm --target wasm32-unknown-unknown
```

The raw WASM artifact is produced in target/wasm32-unknown-unknown/release. A future frontend build must run the matching wasm-bindgen CLI or wasm-pack to generate JavaScript bindings. The exported functions are validateProject, applyCommand, evaluateComposition, suggestTeams, hitTest, computeReport, exportProjectJson and importProjectJson.

Each export returns an object with ok and value on success or ok and issues on failure. An issue has code, path and message. JavaScript conversion failures may throw. Initialize the generated bindings once before calling exports. The host owns media Blobs, ID generation, IndexedDB and browser lifecycle.

## Interchange

JSON exports use format strawberry-nexus and formatVersion 1. The current Rust envelope embeds the guild in the project and includes exportedAt and mediaIncluded. JSON does not embed media. Imported asset IDs must be resolved or marked missing by the host. Complete archives and ID remapping are future frontend responsibilities. Import validates without modifying existing state and limits input to 16 MiB.

## Scoring

Coverage uses maximum matching between assigned players and requested role slots so a multi-role player fills at most one slot. Availability is the fraction available among assigned players with known availability. Balance compares team sizes to capacity-proportional targets, normalized by total capacity. Missing components are omitted and the 0.5, 0.3 and 0.2 weights renormalized. Suggestions greedily fill role slots from unassigned players, excluding explicitly unavailable players and preferring known availability, then stable IDs. They do not select builds or predict performance.

## Verification

Run cargo fmt --all, cargo check --workspace --all-features, cargo test --workspace and the WASM build above. The fixture in tests/fixtures/project.json is synthetic and contains no game statistics. Browser binding execution and storage integration require a future frontend test harness.
