# Combo Solution admin dashboard

The dashboard is served at `/admin`. It uses a SQLite database file and exposes write and backup routes only to a signed-in administrator. The public catalog endpoint returns catalog content only; it never returns authentication settings or database file bytes.

## Owner sign-in and password changes

Open [Admin](https://rajmobile.shop/admin) and use the Gmail address configured for the owner plus the separate Combo Solution admin password. The address is the username. Google does not handle this sign-in. Never enter the password for your Google account.

Choose [Account](https://rajmobile.shop/admin#account) and enter the current admin password. Enter the new password twice and select **Change password**. Use 14 to 256 characters. This device stays signed in and other sessions expire. The Gmail address is read-only. There is no public registration.

The signed-out login page does not expose the owner's address. Changing the password stores a salted verifier on the volume in a separate file ending in `.owner.sqlite`. Restoring a catalog backup cannot change the login. Keep that file alongside the catalog and download counters when moving the volume.

If the owner forgets the admin password, generate a new verifier with the local script below and replace `ADMIN_PASSWORD_HASH` on the shop service in Railway. A new deployment with a newly generated verifier resets the admin password and retires old sessions. Keep `ADMIN_EMAIL` and the session secret in the service configuration.

## First-time setup

1. Mount a Railway Volume to the existing AJAY MOBILE SHOP service at `/data`.
2. Configure the following service variables in Railway.

   - `CATALOG_DB_PATH=/data/ajay-catalog.sqlite`
   - `ADMIN_ORIGIN=https://rajmobile.shop`
   - `RAILWAY_RUN_UID=0` (allows the startup shim to prepare a root-mounted Railway Volume, then it drops the web server to the unprivileged `node` user)
   - `ADMIN_SESSION_SECRET=<at least 32 random characters>`
   - `ADMIN_EMAIL` set to the single owner Gmail address
   - `ADMIN_PASSWORD_HASH=<generated scrypt hash>`

3. Generate the password hash locally with `node scripts/create-admin-password-hash.mjs`. The password is entered without echo. Store the resulting hash directly in Railway Variables; do not commit it or put it in client code.
4. Generate `ADMIN_SESSION_SECRET` with a password manager or a cryptographically secure random generator. Keep it private and do not reuse the admin password.
5. Deploy the Next.js application to the existing service with the persistent volume mounted. The Docker image uses Node.js 24. The startup shim checks that the database file is inside the volume, prepares the required ownership, and drops the web server to UID 1000. The app refuses production startup when the volume or `CATALOG_DB_PATH` is missing.

On the first database open, the existing `src/data/compatibility.json` is copied into SQLite only if the database has no catalog row. A populated database is never replaced by the seed. The source JSON remains unchanged. The current phone numbers remain in the storefront source: `9651198682` and `7992173502`.

## Data durability and backups

The SQLite file is written atomically under the configured volume path. Keep the service to one active replica because Railway volumes are mounted to one service instance at a time. In the Railway service's **Settings → Backups** panel, enable daily, weekly, and monthly backups, and create a manual backup before any bulk catalog cleanup. The dashboard also provides an authenticated SQLite backup download at **Download backup**.

Railway documents volume backups, including scheduled daily, weekly, and monthly schedules, in its [volume backup guide](https://docs.railway.com/volumes/backups). Volume persistence and mount paths are covered in the [Railway volume reference](https://docs.railway.com/volumes).

The admin dashboard also accepts a SQLite backup through **Restore backup**. Restore is session-protected, limited to 10 MB, checks the imported catalog structure before replacing the database, and advances the public revision so storefront tabs refresh. Keep a Railway volume backup before restoring an older snapshot.

## Admin behavior

- All catalog edits are saved to SQLite and become public immediately after the database write succeeds; no GitHub push or Railway redeploy is needed for catalog data changes.
- The storefront checks the catalog revision and refreshes published data in open tabs about every 15 seconds.
- Login checks the owner’s email and a scrypt password verifier. A signed HttpOnly/SameSite=Strict session lasts 12 hours. Admin writes require a matching origin. Login and password changes share a rate limit.
- Keep the Railway environment variables private. If the session signing secret is rotated, sign out and sign in again on all admin sessions.

## App downloads

Sign in at [App downloads](https://rajmobile.shop/admin#downloads) or choose **App downloads** beside **Catalog** in the admin panel. The view refreshes once a minute while visible. Use **Daily** for the last seven days or **Monthly** for twelve months. All periods follow India time. Select a day or month for the exact counts. A dash marks periods before tracking began.

- **Website downloads** counts a complete APK stream from the shop. Clicks, manifest fetches, HEAD requests and partial byte ranges do not increment it. Downloads split into multiple range requests may be missed. A completed stream does not prove installation. Repeat downloads count, and builds from 3.7.1 mark in-app update requests.
- **Instagram** includes downloads from the [tagged bio link](https://rajmobile.shop/?utm_source=instagram), recognised Instagram referrals and the Instagram browser. Visitors who type the address or open an untagged link in another browser can lose attribution. A forwarded bio link retains its source tag.
- **First opens** counts one report per fresh installation starting in 3.7.1. The app saves a random one-time receipt before sending, retries when possible and replaces it with a local completion marker after confirmation. The server stores only a digest for duplicate detection. Reports count on receipt, so a phone without a connection may be counted later. Uninstalling and reinstalling can count again. This metric is an estimate based on app reports.
- **All APK versions** reads GitHub download counts from the APK assets of the current release tag, including the older versions still available. Counts may include repeat or partial requests and overlap website downloads. Do not sum these sources. A saved count is shown with its timestamp if GitHub becomes unavailable.

The private stats endpoint reuses the admin login. A separate SQLite database beside the catalog uses the same volume and a filename ending in `.stats.sqlite`. Store-level aggregates and first-open receipt digests survive catalog restores. The **Backup** button exports the catalog only. Use a volume backup to preserve both databases. Run `node scripts/test-downloads.mjs` for isolated counter tests and `npm run test:admin` after the production build for authentication and catalog regression checks.
