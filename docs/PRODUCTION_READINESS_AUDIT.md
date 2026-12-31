# Production readiness audit

## Assessment

Suitable for a controlled local beta with regular external backups. General production release remains conditional on deployment verification, representative device testing and the outstanding items below. This audit did not include a cybersecurity assessment or vulnerability scanning.

## Scope and findings

| Area | Observation |
| --- | --- |
| Rust | Workspace separates shared types, domain, validation and engines. Core dispatch validates before and after changes. Clippy initially failed on eight warnings. |
| TypeScript | Strict type checking passes. Workspace state coordinates WASM and storage, with separate UI, map geometry, rendering and history modules. Some operations copy the complete project. |
| WASM | Release compilation and runtime smoke checks pass. The boundary transfers full projects for commands and reports, which can increase allocation and latency for large projects. |
| Rendering | Canvas rendering, spatial hit testing and animation-frame scheduling are present. The image cache previously retained images from visited maps. |
| Memory | Map history is bounded per board, but session histories and project copies can grow with workload. No browser heap profile or long-duration soak was measured. |
| IndexedDB | Transactions, revision checks, staged operations and snapshots support recovery. A blocked upgrade could leave an eventual connection open. Browser eviction and quota exhaustion remain possible. |
| Backup and import | Snapshots restore as copies and duplicate imports do not overwrite projects. Project exports could exceed the former 16 MiB import limit. JSON excludes binary media, which must be retained separately. |
| Validation and errors | Rust validates references and document structure. Invalid records are preserved for recovery. Service-worker registration failure is currently silent, so offline installation is not guaranteed on every device. |
| Accessibility and layout | Semantic dialogs, labels, focus handling, reduced motion and responsive navigation are implemented. Mobile Chromium flows pass. No formal accessibility conformance or screen-reader assessment was performed. Canvas editing has limited mobile test coverage. |
| Compatibility | Tested bundled Chromium on desktop and emulated mobile. Firefox, WebKit, physical mobile devices and native media codec differences remain unverified. |
| Privacy | Projects are stored locally and the UI warns about device isolation and browser data loss. External video locations are references. This is a functional observation only. Security-focused review was outside this audit. |
| Dependencies | Cargo lockfile resolved without duplicate versions for the host target. Installed frontend direct dependencies matched their declared versions or lock resolution. No online freshness or vulnerability assessment was performed. |
| Delivery | No CI workflow existed. A checks workflow was added. GitHub Actions execution and a live Pages deployment have not been verified. |

## Changes made

- Fixed Clippy findings in team composition without changing assignment behavior.
- Released unused map image bitmaps when switching active maps or comparisons.
- Closed IndexedDB connections from abandoned blocked-upgrade requests and added a regression test.
- Replaced the project import size rejection with a browser confirmation above 16 MiB. This allows large project exports to be imported, subject to available memory. Player-only transfers retain their separate limit.
- Removed unused frontend core wrappers for legacy reports, scores and suggestions. Public Rust APIs remain available.
- Added a CI checks workflow, a native analytics benchmark and a large-export regression test. Added an explicit Vite base-path override for root-based CI browser tests.

## Verification

| Check | Result |
| --- | --- |
| `cargo fmt --all --check` | Passed |
| `cargo check --workspace --locked` | Passed |
| `cargo test --workspace --locked` | 31 passed |
| `cargo clippy --workspace --all-targets --locked -- -D warnings` | Passed after fixes |
| `pnpm typecheck` | Passed |
| `pnpm test` | 24 passed |
| `pnpm build` | Passed for root and `/strawberry-nexus/` base paths |
| `pnpm test:wasm` | Passed |
| `pnpm test:e2e --reporter=line` | 15 passed, 3 intentionally skipped on mobile |
| `pnpm bench:map` | Completed |
| `cargo run --release --locked -p nexus-core --example bench_analytics` | Completed |

The first browser attempt explicitly selected system Chrome, which was unavailable. The bundled Chromium retry completed successfully. A `pnpm list` attempt failed on the local pnpm store database; direct installed package manifests were checked instead. CI has not been run remotely.

## Performance observations

Single local runs on Windows. Synthetic workloads do not establish production latency targets.

| Map objects | Index | 1,000 hit queries | Transform all |
| ---: | ---: | ---: | ---: |
| 1,000 | 3.01 ms | 2.91 ms | 0.61 ms |
| 10,000 | 5.95 ms | 8.09 ms | 0.71 ms |
| 50,000 | 10.46 ms | 12.92 ms | 3.08 ms |

| Synthetic analytics records | Native calculation | JSON serialization | Report bytes |
| ---: | ---: | ---: | ---: |
| 1,000 | 2.22 ms | 0.61 ms | 291,081 |
| 10,000 | 23.86 ms | 5.74 ms | 2,910,087 |
| 50,000 | 124.12 ms | 27.57 ms | 14,590,087 |

The production build produced approximately 2.22 MB WASM (481 KB gzip), 385 KB JavaScript (115 KB gzip) and 28 KB CSS (7.5 KB gzip). Map timings measure geometry operations in Node, and analytics timings use native Rust. Neither measures browser rendering frame times, WASM transfer costs or peak memory.

## Remaining release work

1. Run CI on the actual repository and verify Pages deployment, subpath navigation and offline reload on the hosted site.
2. Profile cold start, save latency, frame times and heap growth on representative desktop and mobile hardware. Measure p95 over repeated runs against `PERFORMANCE_PLAN.md`.
3. Test Firefox and WebKit, physical touch editing, screen readers and keyboard-only workflows. Mobile map editing, video playback and report printing were skipped in the browser suite.
4. Exercise storage quota exhaustion, eviction, multi-tab contention and interrupted upgrades on real browsers. Keep external copies of project JSON and original media.
5. Surface offline installation failures and add a visible offline-ready indicator. Service worker support requires an appropriate secure context.
6. Review large-project memory use and incremental processing. The large-file confirmation does not prevent browser memory exhaustion.
7. Obtain a separate qualified security and privacy assessment before a public release. This audit did not perform security-focused review, scanning or penetration testing.
