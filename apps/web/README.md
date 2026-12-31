# STRAWBERRY NEXUS web foundation

The browser application uses React, strict TypeScript, Vite, Tailwind CSS and the Rust core compiled with wasm-bindgen. Projects are stored in IndexedDB. JSON import and export use the Rust validation boundary.

## Local setup

Install Node.js, pnpm 11.25.0, Rust and the WebAssembly target. Install the wasm-bindgen CLI version recorded in the workspace Cargo.lock.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.132 --locked
cd apps/web
pnpm install --frozen-lockfile
pnpm dev
```

The build script checks that the CLI matches Cargo.lock. On Windows, Rust may also require the Visual Studio C++ build tools and a developer shell.

## Verification

```sh
pnpm test
pnpm build
pnpm test:wasm
pnpm exec playwright install chromium
pnpm test:e2e
```

End-to-end tests use the production build and an isolated browser profile. Set PLAYWRIGHT_CHANNEL to an installed Chromium channel such as `msedge` to use that browser instead.

## Production and offline use

Publish the contents of `dist` after building. GitHub Actions builds use the `/strawberry-nexus/` base path for GitHub Pages. The production build generates a scoped service worker that precaches the application shell and WASM. Offline use requires a successful first visit over HTTPS or localhost. Development mode does not install a service worker.

Tactical Map, Battle Manager and Replay Room currently provide read-only overviews of imported records. Editing tools remain planned. Browser storage can be cleared by the browser or operating system, so export JSON backups from File Manager.
