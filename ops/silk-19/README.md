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
This release sends no email and has no payment integration.

## Recovering pending photo jobs

For an eligible, confirmed product save the web Worker waits up to 750 ms for
the queue. On rejection or timeout it waits up to another 750 ms to save the
timestamp and product ID in a private `!photo:` key for seven days. A successful
send requires no KV write. After three consecutive send failures the isolate
defers new jobs to KV for one minute, then allows one send to test recovery.
This does not change the merchant's confirmed save result.

After resolving a queue outage, open the MFA-protected admin dashboard and
expand **Product photo alerts**. Use **Retry pending jobs** once, then allow
one minute before refreshing. Each same-origin POST selects up to five pending
entries, oldest first, groups repeated product IDs and removes only the entries
whose send succeeded. A failed send stops that batch. Refreshing the dashboard
alone never enqueues work. There is no periodic scan. The dashboard shows up to
100 keys and checks store application notices separately if photos fill the first batch, so clear older pending entries to reveal more. Handle terminal consumer
failures using [the DLQ procedure](./photo-dlq.md).

The cooldown is per isolate. KV visibility delays, concurrent operators and
late queue confirmations can cause duplicates. Every job only warms the current
public photo after a new publication check. The database commit and queue send
are separate operations. A crash before handoff or simultaneous failure of
both bindings can still lose a job. For `photo_handoff_unconfirmed`, use the
validated product ID in restricted logs to check the pending records before a
manual resend. Never copy these identifiers to aggregate analytics.

Check `photo_queue_unavailable`, `photo_retry_cleanup_failed` and
`repeated_service_failures` in Worker logs. The last event requires five server
failures in a minute for one operation in an isolate and is muted there for five
minutes. Use [aggregate metrics](./monitor-interface.sql) for wider trends.
No external notifications are sent.

### Reliability checks for the public storefront

- CI checks repository history on pushes to every branch and on pull requests.
  In a new checkout install Gitleaks 8.28.0, then set `git config --local core.hooksPath .githooks`
  if there is no existing hook manager. The pre-push hook checks outgoing revisions.
  For API-based submissions, run the same check locally before uploading the tree.
- After preparing a build, run `node ops/silk-19/check-storefront.mjs --load`.
  It issues 1,000 synthetic page reads in batches of 5, 20 and 40 on local workerd.
  Supabase, image data and bindings are fixtures. This tests rendering, never live capacity.
  Point CC_OFFLINE_MODULES at a privately retained modules.json for a rollback rehearsal.
  A source archive is not a backup of merchant rows or uploaded photos.
- Five server errors in one operation within a minute on one isolate trigger a
  private dashboard notice for an hour. The latest page, catalog, grid or product write
  incident is shown after dashboard refresh. There is a five-minute cooldown.
  Store-application notifications fall back to the same 24-hour KV marker if the
  queue rejects a send. Neither path changes the application or emails clients.
- Minute-long, per-isolate burst limits use rotating anonymous keys. Database
  quotas and authorization remain authoritative. Interactive searches and comparisons use an anonymous, revision-checked read
  behind a 180 requests/minute edge limit. Product changes have an additional
  90 requests/minute burst limit. Neither replaces per-account database controls.
  Plain GET requests for storefront pages are unaffected.
- Payment webhooks stay disabled pending a provider. Enable only after validating
  provider signatures on the unmodified body, event uniqueness, expected account,
  server-side amounts and replay handling with test credentials.
