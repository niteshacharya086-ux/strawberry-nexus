# Development roadmap

## Phase 0 — review

Approve the product scope, data model, module boundaries and deployment assumptions. Confirm role vocabulary, team scoring weights, supported devices and media size budgets. Check Pages eligibility for the private repository and whether a public application URL is acceptable. No implementation begins before approval.

## Phase 1 — foundation

Establish the Rust workspace, typed contracts, WASM adapter, React shell, Vite and Tailwind. Build a minimal static artifact and CI checks. Define fixture formats and initial IndexedDB stores. Exit when native and browser tests agree on a sample validation result and a static preview loads.

## Phase 2 — guild and roster

Implement guilds, projects, players, builds and teams. Add command validation, autosave status and revision conflict handling. Introduce explainable composition suggestions. Exit when a project can be saved, reopened and edited without losing references.

## Phase 3 — tactical editor

Implement Canvas rendering, coordinate transforms, layers, markers, text, strokes and shapes. Add history, keyboard editing, zoom and pan. Exit when standard fixture performance and accessible editing tests pass.

## Phase 4 — phases and replay

Add ordered phases, board links, local video playback and timestamped annotations. Handle unsupported media and missing assets. Exit when a replay annotation can be saved and restored with its board reference.

## Phase 5 — portability and reporting

Implement versioned JSON and complete archive export, import preview, migration and recovery snapshots. Add derived reports and print view. Exit when exported fixtures round-trip and invalid imports leave stored projects unchanged.

## Phase 6 — offline release

Complete service-worker installation and update flows, browser testing and Pages deployment. Verify offline editing on supported devices and test rollback behavior. Release only after deployment eligibility and public visibility are understood.

## Deferred work

WebGL, OCR, automatic replay analysis, multi-device synchronization and live collaboration are outside V1. Future extensions should use stable domain commands, versioned contracts and repository interfaces. No backend is required for the proposed V1.

## Risks and decisions

- Browser storage may be evicted or exhausted. Provide visible storage status, backups and recovery.
- Video files can dominate storage and export size. Establish size limits through device testing.
- WASM serialization may outweigh computation for small edits. Profile before adding workers or more complex boundaries.
- Private repository Pages eligibility and site visibility may conflict with expectations. Confirm before deployment.
- Role scoring can appear more authoritative than the input warrants. Show weights, missing ratings and component scores.
- Browser codecs and service-worker behavior vary. Maintain a tested browser matrix.
- Reference feature parity is partially observed. Validate workflows with users before treating untested behavior as a requirement.
