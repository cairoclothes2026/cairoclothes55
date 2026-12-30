# Cairo Clothes · Vertical silk 19, family hero and background photo jobs

## Current source release 19

Prices are validated on the final discounted amount in integer piastres. Use
`cc-price-19.mjs` for the preview. The earlier entry paths now re-export that code.
The dated trigger migration replaces the 50-pound trigger. Never apply a
historical catalog snapshot as a new migration or overwrite a merchant edit.

[Manual release guide](./manual-release.md) is the single release procedure.
Prepare a clean Vinext build from reviewed source. Run the offline Worker check
and package the candidate with `prepare-source.mjs`. Check the final
`/cc19/static/` browser paths, restored module hashes and retained bindings.
Activating a candidate requires a separate authorized manual run on main once
the reviewed workflow is in place there. Never use a locally prepared artifact
as evidence that a live deployment or a database migration succeeded.

The [archive](./archive/README.md) preserves the earlier bundle adapters,
their preparation helpers and older release notes for regression analysis only.
Runtime and build entry points must remain independent of the archive.

supabase/bootstrap/catalog_cache.sql captures the revision source already
installed in production for use on clean databases only. Only anonymous catalog
reads may use the edge cache. Check the revision before serving a hit and again
before saving a result. Fall back to database reads if the check fails.

The detached-image trigger handles future confirmed replacements and deletes.
It never scans historical images for removal. The application removes only
unreferenced objects authorized for that session. The photo consumer stores
the last failed job per product for seven days in PHOTO_ALERTS. The authenticated
admin endpoint requires MFA. Merchant application status is shown on the dashboard.
Account email (including codes) uses Supabase Auth. Optional Resend store and photo notices require an explicit mode and credentials. Test mode restricts delivery to the administrator. Acceptance is separate from delivery. This release has no payment integration.

Use existing CC_PERF data to compare queue-age by work type (first number in milliseconds since enqueue, second delivery attempt), notification and photo outcomes, retries and terminal failures. These observations cover delivered messages only. Check the provider's oldest outstanding message and backlog before assuming the queue has drained. Application notices run first within a batch, with unchanged concurrency. A persistent delay across batches warrants a separate queue after quota review.

The admin view reads up to three pages of 100 keys per request, with a continuation and a dedicated latest-prefix lookup for truncated scans. A successful retry starts the five-minute cooldown. KV visibility between isolates is eventual. The local in-flight lock cannot guarantee cross-isolate exclusion.

For public pages, compare server duration to sampled LCP and INP by fixed route group and viewport. One quarter of visual samples measure CLS instead of LCP. CLS is stored as a unitless score. Other timings use milliseconds. Each navigation sends up to two measurements. Do Not Track suppresses them. Navigation responseStart and responseEnd are in the next two duration fields, zero if unavailable.

Interactive filters and comparisons POST anonymous inputs to `/api/catalog/page`. The edge checks the current public revision for each page. Search terms, coordinates and account IDs do not appear in cache URLs or metrics. Isolate limits are separate from weekly search credits. Five upstream catalog failures within one minute produce a `catalog/repeated_failures` signal with a five-minute cooldown in that isolate.

Report click acceptance, throttling and failures separately. Acceptance does not distinguish duplicates. Owner reports expose the counts query duration via Server-Timing. Simulated provider failures exercise recovery only. They do not establish production capacity, email delivery, provider quota or a new billing allowance.
