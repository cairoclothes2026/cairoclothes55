# Cairo Clothes · Silk wave 19 and background photo jobs

Cloudflare rollout ce4fffee-a84e-479c-b82e-129e7d289a29 based on 9eafa381 (build 462e0f7). The GitHub baseline 39f0960 predates the public catalog revision and image cache changes running on Cloudflare. Reconcile that baseline before a clean application deployment. This archive records the source changes for the new release and does not trigger a main deployment.

## Header

The default and locale layouts load the scoped stylesheet and two SVG variants under public/. They reproduce the full-height 4.6-second wave, crop the original two-ink artwork at the end of the name and leave the footer alone. The legacy animation observes a hidden element, so it stays idle. Reduced-motion visitors receive static paths.

## Workers

The application entry module cc-release.js delegates normal traffic to the original Vinext index.js. build-assets.mjs generates the three inline resources from public/ for an upload preserving existing assets. adapt-base.mjs records the guarded layout and instrumentation changes to the 222-module baseline. Only apply that transform to the named base. The full series is already published. For a comparison against a saved baseline apply adapt to the original 222 modules, add cc-release.js, silk-assets.js and metrics.js, apply adaptGrid to the resulting 225, then add grid-catalog.js and apply adaptRoot followed by adaptEdges. The final header revision starts from 136f2052 and changes two stylesheet links and the generated silk-assets.js module. The stylesheet and SVG URLs include ?v=2 to update cached copies. Do not reapply this to production. Neither source maps nor the old production artifact are needed to review the diffs. The base code and original site assets are not included. The worker metadata retains assets and the deployed secret binding by type without storing its value.

On successful product creation or edit the producer queues only a product UUID using waitUntil. The separate consumer calls the existing anonymous product image route through the service binding. That route rechecks publication on every attempt, validates type, bytes and size, and owns the edge cache. A removed product ends the job. Errors have up to three retries. There is no public queue endpoint. The check-release message is an operator-only smoke test of fixed public paths and writes only aggregates without request data.

## Measurement

Workers Analytics Engine dataset cc_performance_v1 records operation, state, duration in milliseconds, response code and optional validated byte count. Filter out probe traffic and rollout checks for capacity analysis. Review cache hit ratio, latency percentiles, errors and queue backlog with Supabase load before considering replication or sharding.

## Image cards

The server serializes only the initial discovery, shop and directory image props as /images/cc-grid-UUID.ext. The same media endpoint serves both layouts after validating publication. Raw catalog records and structured metadata remain unchanged. Browser-side incremental reads can still use the original storage CDN. The route still reads the current authorization state from the database even for a hit.

## Tests

Run node ops/silk-19/test.mjs with Node 22+. This test runs the modules against a temporary local stub, with no production credentials and no network I/O. The private check-release task tests the deployed resources on demand, including two requests for an existing public listing. If that product is removed, update the two probe fixtures. Production queue processing uses the message's validated UUID.
