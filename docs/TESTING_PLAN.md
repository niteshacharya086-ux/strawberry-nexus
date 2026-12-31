# Testing strategy

## Test layers

| Layer | Coverage |
| --- | --- |
| Rust unit tests | Commands, invariants, coordinate transforms, ordering, scoring and report calculations |
| Rust property tests | Undo round trips, finite bounds, deterministic scoring and referential integrity |
| Contract fixtures | Rust and TypeScript agree on JSON fields, enum values, errors and migrations |
| Frontend unit tests | Selectors, forms, rendering transforms, file previews and repository state transitions |
| Browser integration | IndexedDB transactions, revision conflicts, media lifecycle and quota failure handling |
| End-to-end | Project creation through board editing, export, restore and offline reopening |
| Manual review | Keyboard navigation, screen reader labels, touch interaction and visual quality |

## Required scenarios

1. Create a guild and project, add players and builds, assign teams and inspect score components.
2. Import a board image, add markers and strokes, reorder layers, lock a layer, undo and redo a move.
3. Add ordered phases and link boards. Reject deletion of referenced records until references are resolved.
4. Open a supported local video, add a timestamped note and reopen the project. Handle an unsupported codec without data loss.
5. Export JSON and a complete archive. Restore into a new project and compare normalized records and asset bytes.
6. Reject malformed JSON, unknown future versions, duplicate IDs, missing references and nonfinite coordinates without changing existing data.
7. Open two tabs, edit the same revision and confirm the second save detects a conflict. Verify save failure remains visible.
8. Install the offline shell, disconnect, reload and edit existing data. Reconnect and verify a later shell update preserves projects.
9. Upgrade a previous database fixture and test interruption and recovery. Confirm unsupported versions remain intact.

## Tooling

Use cargo test for native crates and wasm-bindgen browser tests for the adapter. Use a TypeScript test runner for pure frontend logic and component tests. Use Playwright for browser workflows against a local static preview of the production build. Run Chromium and Firefox in CI, with WebKit and physical mobile checks during release review. Test offline behavior against the production service worker rather than the development server.

## Gates

Require formatting, Rust tests, TypeScript checks, frontend tests, production WASM build and browser smoke tests before merging to main. Add migration fixtures for every schema change. Include accessibility checks and manual keyboard review for editor changes. Keep test media small and appropriately licensed. Capture failures with synthetic data only.
