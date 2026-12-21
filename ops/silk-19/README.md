# Cairo Clothes · Vertical silk 19, family hero and background photo jobs

Cloudflare rollout 5b074795-f19d-47ed-9073-aaba1231cb6e based on 9eafa381 (build 462e0f7). The GitHub baseline 39f0960 predates the public catalog revision and image cache changes running on Cloudflare. Reconcile that baseline before a clean application deployment. This archive records the source changes for the new release and does not trigger a main deployment.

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

Rounding is an optional draft edit at fixed discount percentage. The proposed list price is shown before applying the change. Save uses the existing merchant endpoint. Very low prices are never rounded down to free. The weekly search quota is still evaluated normally. Public discovery, category and product data is keyed by a fresh database revision on every read, now with 900 seconds of cache retention. A current authorized photo is required even for a 304 response. The latest arrivals update retries once after failure. These notices are in-site only.

Run node ops/silk-19/test.mjs, node ops/silk-19/test-interface.mjs, node ops/silk-19/test-price.mjs and node ops/silk-19/test-perf.mjs. Use monitor-interface.sql for aggregated timings, grid revalidation and background job counts.

## Search icon
The search icon uses the supplied charcoal C, hanger and orange shirt. The 384 × 384 PNG and the Organization logo share /cairo-clothes-hanger.png. The previous shirt URL remains available. /favicon.ico also provides 16, 32 and 48 pixel versions. The icon patch uses addSearchIcon on the interface version ba40ff19-462c-4183-8e7c-4116502eabea and updates cc-release.js to serve the binary assets. Run node ops/silk-19/test-icon.mjs for the icon checks.
