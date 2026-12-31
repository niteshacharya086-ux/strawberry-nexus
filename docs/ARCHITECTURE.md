# STRAWBERRY NEXUS — architecture

## Status and scope

Design proposal for review. No application implementation is included. Nexus is an independent, local-first Guild Intelligence and Strategy Platform for game planning. V1 supports one browser profile per installation, multiple projects, editable boards, replay annotations and derived reports. It has no server, account system, synchronization service or external database.

## Reference research

Sources are the [live planner](https://niteshacharya086-ux.github.io/strawberry-planner/) and [public repository](https://github.com/niteshacharya086-ux/strawberry-planner). Earlier browser inspection showed a guild entry screen and the editor's accessibility controls. The entry form was not submitted during inspection, so editing was not verified end to end. The public [index.html](https://github.com/niteshacharya086-ux/strawberry-planner/blob/main/index.html) on main was read as source. No changes were made to that repository. The source was not pinned to a commit.

| Evidence | Verified observation |
| --- | --- |
| Live entry screen | Guild name and ambient motion preference |
| Live editor controls | Roster search and grouping, team creation, player import and screenshot scan, image/video tabs, map tabs, markers, drawing, erasing, text, zoom, pan and slideshow |
| HTML source | Handlers and data structures for roster assignment, drawing history, JSON export and import preview, localStorage and storage events |
| HTML source | Export includes image backgrounds and custom icons; the export dialog says device videos are excluded |
| README | Static app, local media, themes and browser-local data. README states OCR needs a CDN, while source includes bundled asset loading. Actual offline OCR behavior was not tested |
| Repository listing | HTML entry, assets, local launcher and README. README says no software license is included |

The reference was not benchmarked. Cross-tab conflict resolution, accessibility coverage, recovery guarantees and report capabilities were not established. Treat these as Nexus design opportunities, not verified deficiencies. Independently implement all code and use original or appropriately licensed assets.

## System boundaries

- React owns navigation, forms, focus management and transient UI state.
- TypeScript owns browser APIs, persistence, import file handling, rendering and the WASM adapter.
- Rust owns deterministic domain commands, validation, geometry, composition rules and analytics.
- IndexedDB stores project documents, binary media and bounded recovery snapshots.
- Canvas 2D renders the tactical surface. WebGL is an optional future renderer behind the same interface after profiling.
- A service worker caches the versioned application shell and WASM for offline reopening after successful initial installation.

Input flows through a typed command adapter to Rust. A successful command returns a new document and change metadata. The frontend publishes the committed state and schedules persistence. Pointer previews stay transient until a gesture completes. Reports are derived from committed data.

## Repository boundaries

The existing scaffold has separate crates for core, domain, player_engine, team_engine, strategy_engine, map_engine, battle_engine, analytics_engine, validation and shared_types. Core coordinates commands and exposes the WASM boundary via a feature-gated adapter. Keep domain rules free of browser APIs. Avoid dependency cycles by placing shared IDs and scalar types in shared_types and records in domain. Engine crates depend on these records. Validation checks cross-record invariants. Core orchestrates the engines. Native tests use the same rules as WASM.

## Frontend

Organize apps/web/src into app, features, components, renderer, platform, persistence and contracts. Each feature owns its view and selectors. A single committed project store feeds all views. Use route state or hash routes for static hosting, with a project ID and board ID validated on navigation. Forms keep drafts until submission. Provide a DOM layer list and numeric position editing for users who cannot use a canvas.

## Privacy and scope

Project data and imported media stay in browser storage. Export is an explicit user action and may include player names and media. Show contents before export and explain that downloaded files can be shared. No analytics telemetry, remote fonts or third-party runtime requests are planned. Local profiles provide labels and preferences, not identity verification or access separation. Shared browser profiles can expose the same local data. Hosting providers receive ordinary requests for app files.

## Decisions and open questions

Use normalized board coordinates, stable IDs, a versioned JSON format and a transactional repository. Prefer Canvas 2D until measured demand warrants WebGL. Use manual player ratings with explainable composition scores. Defer live collaboration, game integrations, OCR and automatic replay analysis. Confirm game-specific role vocabulary, scoring weights, media size limits and target mobile browsers before implementation. Private repository visibility does not guarantee a private Pages site. See DEPLOYMENT_PLAN.md.
