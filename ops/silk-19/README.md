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
