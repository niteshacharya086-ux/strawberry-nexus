# STRAWBERRY NEXUS

An independent, browser-local strategy planning application. This repository is the initial project scaffold. Application functionality has not been implemented.

## Planned stack

Rust and WebAssembly for domain logic, with React, TypeScript, Vite, Tailwind CSS and Canvas for the browser interface. IndexedDB will hold local data and JSON will support portable interchange. The deployment target is GitHub Pages through GitHub Actions, with offline use after initial loading.

## Repository layout

- `apps/web/` — browser application workspace
- `crates/` — independent Rust domain modules
- `docs/` — design and planning documents
- `tests/` — integration fixtures and tests
- `scripts/` — development utilities
- `.github/workflows/` — automation workflows

## Branches

- `main` is the stable branch.
- `development` is for active development.

## Initial constraints

No required backend, external database, paid dependencies or cloud synchronization. Keep credentials and local environment files out of the repository. The existing Strawberry Planner is a reference only and is maintained separately.
