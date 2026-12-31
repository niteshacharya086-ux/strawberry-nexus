# Cloudflare Pages deployment

Strawberry Nexus is a static React and Rust WebAssembly application. Cloudflare Pages serves the generated files over HTTPS. Project data remains in each visitor's IndexedDB. No application server or database is required.

## Setup

1. Create a Cloudflare Pages **Direct Upload** project named `strawberry-nexus`, with `main` as its production branch.
2. Configure the GitHub repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` using the Cloudflare account's deployment credentials. Enter values directly in GitHub settings. Keep them out of source files and chat.
3. Merge the reviewed workflow into `main` or run **Publish Cloudflare Pages** from `main` in GitHub Actions.
4. Inspect the workflow result and open the production `pages.dev` URL reported by Cloudflare.

The workflow runs Rust, TypeScript, WASM and Chromium tests before uploading `apps/web/dist`. It builds with Vite's root base path. The generated service worker precaches content-hashed assets for offline use after a successful first load.

## Visibility

The GitHub repository can remain private. The deployed website and its JavaScript and WASM are publicly downloadable. Browser-local project records are not part of the deployment. Keep private project exports out of the repository and build output.

## Verification

Check the production URL for the dashboard, WASM initialization, hash navigation, reload and offline operation. Confirm a local project can be saved and reopened. Cloudflare deployment requires an account and configured deployment credentials.

Cloudflare documents [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and the [Wrangler GitHub Action](https://github.com/cloudflare/wrangler-action).
