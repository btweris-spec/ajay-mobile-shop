# Combo Solution on Cloudflare

This is a separate deployment target. Railway continues to use its existing Docker entrypoint. The Worker has no production route in source control. The API starts closed until it has explicit bindings and a verified snapshot.

## Local checks

Use Node.js 24 and run from the repository root.

```sh
npm ci
npm ci --prefix edge
node edge/build.mjs
edge/node_modules/.bin/wrangler deploy --dry-run
node edge/test.mjs
node scripts/test-live.mjs
node scripts/test-downloads.mjs
npm run build
node scripts/test-admin.mjs
```

The build copies only the storefront and admin UI into the static export. It reuses the API handlers with storage adapters in an isolated Worker build. Private files, environment variables and databases must never be put in the asset directory. The test suite creates a temporary account, databases and a local Worker, and does not use production credentials.

## Staging

1. Verify zone ownership, the current DNS record and proxy status, plan limits, and the active Git commit. Use the free Workers plan with SQLite-backed Durable Objects. Keep the existing origin intact. Deploy a new Worker named `combo-solution` from this branch with Workers Builds. Set Node 24. Use the root directory and automatic dependency install, build command `npm ci --prefix edge && node edge/build.mjs` and deploy command `edge/node_modules/.bin/wrangler deploy`. Disable branch previews. Do not attach the real domain yet.
2. Verify the assigned HTTPS workers.dev origin in the owner's dashboard. Configure runtime variables `SERVE=preview`, `STORE_ID=shop-<unique-lowercase-id>`, `TRANSFER_ORIGIN` equal to the exact assigned origin, `TRANSFER_UNTIL` a UTC ISO timestamp less than an hour ahead and `TRANSFER_SHA256` the SHA-256 hex digest of a fresh, random 32-byte hex transfer token. Only the source gets the raw token. Never paste it into chat, code, logs or URLs. Bindings are preserved on subsequent deploys.
3. Run `edge/transfer.cjs` from a one-off source maintenance process with the application volume and the existing application environment. The current Railway Docker image excludes the edge directory. Include only the reviewed transfer script in the temporary maintenance image. Quiesce writes and drain in-flight traffic before snapshotting. Set the source-only secret `TRANSFER_TOKEN` and verified `TRANSFER_ORIGIN`. This writes three protected local safety copies including WAL data, checks their integrity, and sends only the current application state over HTTPS. The active login verifier is carried over. A fresh session key signs new logins. No session secret or plaintext password is transferred. Copies on the origin volume share its failure domain. Keep an independent protected recovery copy before retiring it.
4. The import verifies the normalized snapshot after reading it back inside one SQLite transaction. It refuses to replace any imported store. If the acknowledgement is lost, inspect the committed snapshot before another attempt. Use a separate empty store for any new rehearsal. Remove the transfer secret and digest after verification. Keep the preview origin binding while checking the read-only preview.
5. Compare source and target revision, cleaned catalog, previous feed, owner sign-in, download totals, receipt counts, admin backup, manifest and the APK SHA-256. Preview uses real data with edits and counter writes disabled. Do not treat the staging copy as current if Railway has accepted more changes.

## Production switch and rollback

- Retain the original DNS and route configuration. Use a fresh final snapshot under a short write barrier. Drain or hold requests in the handoff, including first-open events, download counters, edits, password changes and feed sync. Abort the cutover if a consistent copy cannot be obtained. Confirm exact readback, then keep a single writer. Do not resume writes on the old origin after enabling the new store.
- Set the final STORE_ID, remove transfer bindings, set SERVE to live and route the verified proxied rajmobile.shop hostname to the Worker. If the current DNS record is unproxied, plan and test proxy and TLS activation separately. No registrar change is required. The first live API request arms the sync alarm. Public WebSocket updates use the hibernation API. Disconnected browsers fall back to HTTP.
- Recheck public catalog and revision, sync, login, statistics, admin backup, search, Android first-open deduplication in isolation, and the APK endpoints. Use HEAD or a preview request when checking the file. Verify no unexpected changes in counters. Monitor Worker and Durable Object limits and errors before retiring the old service.
- If verification fails before switching, leave Railway serving traffic. If rollback is needed after switching, quiesce the new writer and reconcile changes first. Restore the previous route only when the source includes the new writes. The admin SQLite export covers the catalog and feed baseline. Full recovery also requires the separate owner, receipts and statistics state.
