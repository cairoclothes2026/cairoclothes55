# Cairo Clothes · Vertical silk 19, family hero and background photo jobs

## Current source release 19

Prices are validated on the final discounted amount in integer piastres. Use
`cc-price-19.mjs` for the preview. The earlier entry paths now re-export that code.
The dated trigger migration replaces the 50-pound trigger. Never apply a
historical catalog snapshot as a new migration or overwrite a merchant edit.

Run the unit, role-isolation, pricing, lint and type checks, then both builds.
The Vinext prebuild generates silk-assets.js from the current public files.
Run node ops/silk-19/test-clean-build.mjs for the isolated Worker smoke test.
For a release retaining the existing ASSETS binding, prepare-source.mjs packages
the Worker and public hashed browser JS/CSS without source maps, under the ignored
build folder. Optional --reuse-images requires exact SHA-256 matches for the
seven public binary assets in the previous version. Verify each restored module
against the included manifest before staging. Verify the stored secret binding,
the static binding, runtime settings, analytics, queue and PHOTO_ALERTS before
activating. Keep the prepared bundle outside Git and any public directories.
The adapt-* and prepare-directory scripts document older incremental releases.

supabase/bootstrap/catalog_cache.sql captures the revision source already
installed in production for use on clean databases only. Only anonymous catalog
reads may use the edge cache. Check the revision before serving a hit and again
before saving a result. Fall back to database reads if the check fails.

The detached-image trigger handles future confirmed replacements and deletes.
It never scans historical images for removal. The application removes only
unreferenced objects authorized for that session. The photo consumer stores
the last failed job per product for seven days in PHOTO_ALERTS. The authenticated
admin endpoint requires MFA. Merchant application status is shown on the dashboard.
This release sends no email and has no payment integration.

## Historical releases

## Mobile toolbar and language link v16 (22 December 2026)

Both layouts request the v16 header and interface assets. The controls row on phones
has a 50% shade that gradually blends into the brand background below. The menu links
straight to the alternate language in the same tab using the existing switcher URL.
The mobile filter button restores its own palette on touch or mouse release and keeps keyboard focus visible. Desktop navigation and the v15 walking scene are unchanged. Keep old asset paths
for cached documents. Run `node ops/silk-19/test-toolbar.mjs` to verify the adapter.
Rollback versions are web 03d3d008-9c88-4e10-b22c-45a91455a204 and consumer 70977d85-336a-4fa4-89c4-4c75b2683370.

The v16.1 filter-only update uses ?v=2 on the interface stylesheet so previously cached copies do not retain mouse hover. Its web rollback is 4ebbacd1-3a26-46d6-a627-12a2e56937ea. The v16 probe consumer stays in place.

## Motion v15 (22 December 2026)

The active entry points now use cc-header-15.css, cc-interface-15 and cc-hero-15.
The header moves a repeated static stripe tile left by one period every eight seconds.
The original cream ink and its outline are stationary. More rises above the desktop
trigger in both locales. Sheet transitions run at 80% of the earlier speed with
960 timing samples per second. Display refresh determines the visible frame rate.

The hero renders 180 poses over six seconds using cc-scene-15 and two WebPs.
The poster remains available for reduced motion, data saver, mobile and WebGL failure.
Run `node ops/silk-19/test-motion.mjs`, then `node ops/silk-19/build-assets.mjs`
to bundle the public assets. The guarded adapter accepts the eight v15 entries only.
The photo consumer changes its private release checks only. Rollback versions
are web 2d8324b4-6f96-49c7-9387-abc393b096cf and consumer a7458f58-eabd-47f5-91b9-80c2cb93b548.
The release branch is release/vertical-silk-family. The following history describes prior builds.

Cloudflare rollout a5f71bdc-5ec7-447e-a0c4-08c2095771c4 based on 9eafa381 (build 462e0f7). The GitHub baseline 39f0960 predates the public catalog revision and image cache changes running on Cloudflare. Reconcile that baseline before a clean application deployment. This archive records the source changes for the new release and does not trigger a main deployment.

## Header

The default and locale layouts load the scoped stylesheet and two SVG variants under public/. Full-height vertical lines repeat across the available areas on either side of the original two-ink artwork. The SVG samples the horizontal shift 1,104 times over a single 2.3-second pass, then holds its final position. For sample i, the shift is -10 × cos(πi/1103) rounded to five decimals. The visible refresh rate depends on the browser and display. The legacy animation observes a hidden element, so it stays idle. Reduced-motion visitors receive static paths.

## Homepage motion

HomePage adds an asynchronous module. On screens where the hero was already visible it uses the original family portrait, hand-drawn contour paths, a separate inpainted street texture and a WebGL mesh for each person. The adults take 13 and 14 strides, and the child takes 16 per continuous 32-second cycle at half the previous speed. One moving camera crops the entire original street texture on a single quad. The storefront, pavement, trees and area behind the controls share the same scale and motion. The gradient fades gradually across the center. Every sampled camera position stays inside the photograph. For all three subjects a periodic ankle path drives a two-bone inverse kinematics solver. A depth buffer resolves overlap continuously instead of switching layers. The regression test checks constant bone lengths and joint continuity at all 15,360 instants per cycle. Only rendering opportunities from requestAnimationFrame trigger a draw. The animation pauses offscreen and when the tab is hidden. A control lets visitors pause it. The original still remains available for reduced motion, Save-Data and unsupported devices. Small screens retain the previous layout.

## Workers

The application entry module cc-release.js delegates normal traffic to the original Vinext index.js. build-assets.mjs generates the versioned inline resources from public/ for an upload preserving existing assets. adapt-base.mjs records the guarded layout and instrumentation changes to the 222-module baseline. Only apply that transform to the named base. The full series is already published. For a comparison against a saved baseline apply adapt to the original 222 modules, add cc-release.js, silk-assets.js and metrics.js, apply adaptGrid to the resulting 225, then add grid-catalog.js and apply adaptRoot followed by adaptEdges and adaptVertical. Set the generated silk-assets.js and cc-release.js modules to the files from this revision, then apply adaptWalk, adaptStart, adaptHydration, adaptEndless, adaptFullHero, adaptHalfSpeed and adaptUnifiedStreet. The vertical revision starts from ce4fffee and changes two stylesheet links and the generated silk-assets.js module. The hero revision starts from faea9145 and updates the homepage and the two asset-serving modules. The homepage requests cc-walk-1.mjs?v=7 to attach the canvas only after the first toolbar effect in Discovery. The pause control preserves the current frame if the scene remounts. The stylesheet and SVG URLs include ?v=4 to update cached copies. Do not reapply this to production. Neither source maps nor the old production artifact are needed to review the diffs. The base code and original site assets are not included. The worker metadata retains assets and the deployed secret binding by type without storing its value.

On successful product creation or edit the producer queues only a product UUID using waitUntil. The separate consumer calls the existing anonymous product image route through the service binding. That route rechecks publication on every attempt, validates type, bytes and size, and owns the edge cache. A removed product ends the job. Errors have up to three retries. There is no public queue endpoint. The check-release message is an operator-only smoke test of fixed public paths and writes only aggregates without request data.

## Measurement

Workers Analytics Engine dataset cc_performance_v1 records operation, state, duration in milliseconds, response code and optional validated byte count. Filter out probe traffic and rollout checks for capacity analysis. Review cache hit ratio, latency percentiles, errors and queue backlog with Supabase load before considering replication or sharding.

## Image cards

The server serializes only the initial discovery, shop and directory image props as /images/cc-grid-UUID.ext. The same media endpoint serves both layouts after validating publication. Raw catalog records and structured metadata remain unchanged. Browser-side incremental reads can still use the original storage CDN. The route still reads the current authorization state from the database even for a hit.

## Tests

Run node ops/silk-19/test.mjs with Node 22+. This test runs the modules against a temporary local stub, with no production credentials and no network I/O. The private check-release task tests the deployed resources on demand, including two requests for an existing public listing. If that product is removed, update the two probe fixtures. Production queue processing uses the message's validated UUID.

## Mobile controls and merchant pricing

Before this release the Git branch was copied to backup/2026-12-21-before-mobile-account-205ca8f at 205ca8f915bf09acc68d94c9b01b45a454f70c6d. The pre-change production version is 39b34ba4-ba85-41d9-82d8-beb03283e642 and the separate unassigned rollback version is c0ba86ec-b9a9-4a8c-b06e-44a7acefd51c. To revert the live Worker, first confirm the currently deployed version still belongs to this rollout. Restore the pre-change version to 100% in the Worker deployments screen and verify the public home, login and product photo routes. No database migration or stored price changes are part of the release.

The interface release applies addInterface from adapt-interface.mjs on the prior 226-module Worker with the five public cc-*-12 assets, followed by adaptPerformance from adapt-perf.mjs and the current cc-release.js. Keep existing secrets and assets when staging the new version. Do not run these transforms on a Worker with the changes already applied. The production client files are immutable. The mobile dialog, comparison action, code cells and merchant suggestion progressively enhance existing controls. The source-only success events are available on the next clean build. The live UI also observes the actual completion state. Email-link signup and authenticator verification remain separate.

Version 13 requires the discounted sale price to be a multiple of 50 EGP on creation or any pricing edit. See the merchant review below. The weekly search quota is still evaluated normally. Public discovery, category and product data is keyed by a fresh database revision on every read, now with 900 seconds of cache retention. A current authorized photo is required even for a 304 response. The latest arrivals update retries once after failure. These notices are in-site only.

Run node ops/silk-19/test.mjs, node ops/silk-19/test-interface.mjs, node ops/silk-19/test-price.mjs and node ops/silk-19/test-perf.mjs. Use monitor-interface.sql for aggregated timings, grid revalidation and background job counts.

## Search icon
The search icon uses the supplied charcoal C, hanger and orange shirt. The 384 × 384 PNG and the Organization logo share `/cairo-clothes-hanger.png`. Keep this URL stable. The Worker includes an ICO fallback in 16, 32 and 48 px. The public edge currently redirects `/favicon.ico` to `/cairo-clothes-mark.png`, which serves the same approved PNG. The icon patch uses addSearchIcon on the interface version ba40ff19-462c-4183-8e7c-4116502eabea and updates cc-release.js to serve the binary assets.

Run `node ops/silk-19/test-icon.mjs` before release. After deployment add `--live` to compare the public homepage's initial HTML and all eight icon responses with the local artwork. Check that `/robots.txt` allows the home page and icon. [Google's favicon guidance](https://developers.google.com/search/docs/appearance/favicon-in-search) explains how to request a fresh homepage crawl from Search Console. These checks verify site delivery only. Search results can take days to weeks to refresh.

## Navigation and merchant review, version 13

The pre-change release branch was saved at backup/2026-12-21-before-menu-prices-20ffd6c. For this revision only, the immediate Worker rollback target is 5b074795-f19d-47ed-9073-aaba1231cb6e. Restoring that version restores the previous menu and price checks together. No database migration or bulk price changes.

Apply apply13 from adapt-sale.mjs to that Worker only, passing the four public version 13 files keyed by their root paths. Layouts use the new CSS and module. Legacy URLs remain immutable for open tabs. Leave the existing photo, caching, icon and authentication modules in place. The desktop panel follows the physical rightmost More button. The mobile sheet moves from the reading edge with 480 timing samples per second and uses the display refresh rate. Reduced motion bypasses the effects.

Editing the card price opens the full editor to review the stored discount. A new or changed selling price rounds to the nearest 50 EGP with ties up and a floor of 50 for positive amounts. Explicit zero prices or full discounts stay free. When a change is needed, the merchant reviews the adjusted list price at the same discount percentage and confirms before saving. Unchanged legacy price pairs remain valid for non-pricing edits. The server validates the sale in piastres before upload or quota usage. Older quick writes check the stored discount and match both fields at write time.

Run node ops/silk-19/test-price.mjs and node ops/silk-19/test-sale-route.mjs <path-to-staged-merchant-route> with a local copy of the adapted route. The latter uses a simulated session and database.

## Site request and response controls

The production entry is cc-protected.js. It wraps the v13 cc-release.js module and loads guard.js. These two modules bring the staged Worker to 228 modules. Existing queue, analytics, catalog, images, private bindings, OAuth redirects and cookie refresh remain in place. Use node --test tests/site-guard.test.mjs. Workflow cc-history checks reachable history and only reports counts by rule, with no raw matches in logs or uploaded artifacts.

There is no payment provider or AI agent in this release. The reserved routes reject requests. Activation requires a separate provider integration with verified callbacks, event deduplication and server-side reconciliation. Agent integrations require an explicit tool allowlist and per-user authorization. The browser-managed Supabase session uses secure same-site cookies and the independent reset marker is HttpOnly.

Only apply require_sale_multiple_50 after the price review interface is active. The migration verifies behavior on temporary fixtures and never rewrites catalog data. For a coordinated rollback to pre-v13, first remove only the cc_validate_sale_50 trigger on public.products and the public.cc_validate_sale_50() function, then restore the pre-change Worker. Use the v13 Worker 87b8019f-4e3d-4ba1-a750-fa9c0a98fa9f for a guard-only rollback with mandatory pricing retained.

## Outbound requests (v14)

The source of truth for public product image URLs is lib/product-image-path.ts. The configured HTTPS Supabase project, bucket, store UUID and file UUID with a supported extension must match exactly. The public media handler reconstructs this URL after checking publication, sends no visitor credentials and rejects redirects. The merchant editor uses the same validation for replacement URLs. Image jobs continue to receive product IDs only.

Store coordinates are parsed locally first. For a Google Maps short link the server sends only the share code to one of two fixed HTTPS origins. It reviews each redirect manually and stops after four unique requests or one shared three-second timeout. Keep the media and map tests offline. Run node --test tests/outbound-*.test.mjs tests/merchant-rate-limit.test.mjs with the project dependencies installed.

For the existing 228-module release, start only from Worker a5f71bdc-5ec7-447e-a0c4-08c2095771c4. For each of lib/product-image-path.ts and lib/map-pin.ts, read as UTF-8 and strip types with node:module stripTypeScriptTypes. Pass both JavaScript strings in that order after the Worker module map to applyOutbound from adapt-outbound.mjs. Five modules should change. Preserve static assets and bindings. Confirm the validated GET and HEAD image paths plus the release probes. For rollback restore that prior Worker version. No database or queue consumer changes.
