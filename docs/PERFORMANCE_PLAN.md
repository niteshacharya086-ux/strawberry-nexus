# Performance plan

## Workload assumptions

These are provisional acceptance targets, not measured results. Establish a baseline on a midrange laptop with 8 GB RAM and a current Chrome or Edge release, plus Firefox and a representative mobile device. Record hardware, browser, build hash and dataset. Use generated fixtures with no real player information.

| Workload | Initial target |
| --- | --- |
| Cold load on a simulated 10 Mbps connection with 100 ms latency | Interactive shell within 3 seconds after navigation |
| Warm offline launch | Shell and project list within 1.5 seconds |
| Standard project | 100 players, 10 teams, 20 boards, 500 elements per active board |
| Pointer interaction on standard board | 60 fps target, p95 frame time below 20 ms |
| Command commit on standard project | p95 below 50 ms excluding persistence |
| Local project save | p95 below 500 ms excluding large media imports |
| Large board stress fixture | 5,000 elements, usable pan and zoom with p95 below 35 ms per frame |
| Report generation on standard project | p95 below 200 ms |

## Measurement

Capture performance marks for shell ready, WASM ready, project loaded, command applied and transaction complete. Measure at least 30 runs after warm-up where relevant and report median and p95. Separate cold cache from warm cache. Use browser performance traces to inspect long tasks and memory. Record baseline in CI where practical and use representative hardware for release gates. CI timings alone are not reliable device targets.

## Rendering

Schedule redraws with requestAnimationFrame and invalidate only on changed content or viewport. Cap device pixel ratio initially at 2 and measure visual impact. Cache static background and layer renders where useful. Apply viewport culling and spatial indexing if profiling shows hit testing dominates. Keep pointer previews transient and avoid serializing the project per pointer event. Reuse video elements and revoke unused object URLs.

## WASM and storage

Load the core once per session. Batch geometry requests and avoid crossing the boundary for every point. Measure serialization time separately from Rust execution. Evaluate a worker only when long tasks exceed the interaction budget. Debounce autosave after edits, with a maximum wait and visible pending state. Do not put video bytes through JSON or WASM. Measure storage use before media import and provide cancellation for expensive operations.

## Regression process

Keep representative small, standard and stress fixtures. Track bundle size, WASM size, startup time, frame time and save latency. Investigate regressions above 20% against the recorded baseline. Optimize based on traces. Consider WebGL only if Canvas 2D remains below the agreed target after culling and caching.
