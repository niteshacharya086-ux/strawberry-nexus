# GitHub Pages deployment

## Eligibility and visibility

The authenticated repository check confirmed `strawberry-nexus` is private, `main` is the default branch, Actions is enabled and `has_pages` is false. The Pages endpoint returned 404. The account API returned no plan information, so eligibility for this particular account remains unconfirmed.

GitHub documents private-repository Pages availability for Pro, Team and eligible Enterprise plans. Free personal accounts support Pages from public repositories. A Pages site can be public even when its source repository is private. Confirm the intended audience and plan before enabling publishing. No repository visibility was changed.

See [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Build and routing

The production build compiles `nexus-core` for `wasm32-unknown-unknown`, generates matching wasm-bindgen bindings, type-checks the frontend, and builds Vite output under `apps/web/dist`. The wasm-bindgen CLI version comes from `Cargo.lock`. Frontend packages are installed using the frozen pnpm lockfile.

Pages builds use `/strawberry-nexus/` as the Vite base. Local development uses `/`. Set `NEXUS_BASE_PATH` explicitly for other build locations. Navigation uses URL hashes, so refreshing a module route requests the same static entry point.

Vite emits content-hashed JavaScript, CSS and WASM assets. The post-build script generates a content-versioned service worker and precaches the shell and assets. Offline use requires a successful initial online installation in a supported secure context. Project data remains in IndexedDB. Browser storage can be evicted, so keep external backups.

## Workflows

`.github/workflows/ci.yml` runs checks on pushes and pull requests. `.github/workflows/pages.yml` runs the same core checks, frontend tests and browser tests before creating a subpath build. It verifies the asset manifest and tests subpath navigation, WASM loading and offline reload in Chromium. Only a successful build on `main` can deploy the uploaded `dist` artifact. Manual dispatch is also restricted to deployment from `main`.

## Required GitHub settings

1. Confirm the account plan supports Pages for this private repository and that the intended site audience is acceptable.
2. In repository **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
3. Ensure Actions is enabled and the workflow can deploy to the `github-pages` environment. Review any environment approval rules.
4. Merge the reviewed changes into `main` to trigger the workflow. Inspect the Actions deployment result and open the resulting Pages URL.

No application backend or user-provided deployment secret is required. The workflow publishes only static build output. Do not put personal project exports or other private data into the source tree.

## Verification and rollback

The expected project URL is `https://niteshacharya086-ux.github.io/strawberry-nexus/`. It is not a verified live deployment until the workflow succeeds and the URL is checked. Verify the shell, WASM, navigation and offline reload on the hosted site. To roll back, revert the release commit through the normal review process and allow the workflow to rebuild. Preserve browser data when changing application versions.
