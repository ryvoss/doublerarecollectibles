# Railway deployment

This repository is prepared for one Railway Node service and one Railway PostgreSQL database. Express serves both the `/api/*` routes and the built Vite application, including browser-history fallback for public and `/admin` routes.

## Required environment

- `DATABASE_URL=${{Postgres.DATABASE_URL}}`: reference the private connection URL from the Railway Postgres service. Replace `Postgres` only if the database service has a different Railway service name.
- `DIRECT_DATABASE_URL=${{Postgres.DATABASE_URL}}`: use the same Railway Postgres reference. The application supports a distinct direct URL when a provider supplies one, but Railway's standard Postgres service uses the same URL for both.
- `APP_ENV=REAL`: enables the real-business database guard. The server refuses test-named databases in this mode.
- `NODE_ENV=production`: enables static frontend serving and production error behavior.
- `SESSION_SECRET`: a cryptographically random secret containing at least 32 characters. Generate this outside the repository and store it as a Railway secret variable. Changing it invalidates all active admin sessions.
- `APP_ORIGIN`: the exact HTTPS origin used to open the deployed application, such as `https://app.example.com`. Set this explicitly when using a custom domain. When it is omitted, the app uses Railway's injected `RAILWAY_PUBLIC_DOMAIN`; startup fails if neither value is available.
- `PORT`: supplied automatically by Railway. Do not set a fixed Railway port.

Optional database configuration:

- `SHADOW_DATABASE_URL`: development-only for `prisma migrate dev`; it is not needed by production deployment migrations.

Image configuration:

- Local development: `IMAGE_STORAGE_DRIVER=local` and optionally `LOCAL_UPLOADS_DIR=uploads`.
- Durable S3-compatible storage: `IMAGE_STORAGE_DRIVER=s3`.
- Railway bucket references: `BUCKET`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, and `REGION`.
- Portable aliases: `S3_BUCKET_NAME`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_REGION`.
- `S3_FORCE_PATH_STYLE=true` is optional when an S3-compatible provider specifically requires path-style requests. Railway normally uses the default virtual-hosted style shown in the bucket Credentials tab.

When both forms are present, the `S3_*` name takes precedence. `S3_REGION`/`REGION` defaults to `auto` when omitted. Use Railway variable references rather than copying bucket credentials into source files.

## Railway commands

- Build: `npm run build`
- Pre-deploy: `npm run db:migrate:deploy`, then `npm run auth:bootstrap-admin:if-configured`
- Start: `npm run start`
- Health check: `GET /api/health`

These commands are committed in `railway.json`. Railway automatically runs them in this order for each deployment:

1. Build the application with `npm run build`.
2. Run `npm run db:migrate:deploy` in Railway's deployment environment, where the Postgres private hostname is reachable.
3. Run the guarded initial-admin bootstrap hook. It exits without changing data unless all three explicit bootstrap variables are present.
4. Start the application with `npm run start` only after both pre-deploy commands succeed.
5. Verify the new deployment through `/api/health` before considering it healthy.

No Railway CLI command, local database connection, copied password, or SSH tunnel is required. Commit and push `railway.json`, then trigger or redeploy the app service normally. If the pre-deploy migration exits nonzero or times out, Railway fails the deployment and does not start that release against an unmigrated schema. A five-minute health-check timeout is configured; set a separate Pre-deploy Timeout in Railway's service settings if a migration timeout is desired.

`npm run build` generates the Prisma client, type-checks the app, builds the Vite frontend into `dist`, and bundles the Express server into `dist-server/server.js`. `npm run start` runs compiled JavaScript and does not require the `tsx` development runtime.

The migration pre-deploy command uses `prisma migrate deploy`, which applies the committed migrations in `prisma/migrations`. It does not create development migrations, seed data, reset data, or recreate the database. The separate auth hook can create only the first `AdminUser`, and only with the explicit one-time variables documented below.

## Storefront release gates

An existing service needs the entire release source, not just railway.json. Verify that the intended revision includes the four directories below, prisma/schema.prisma, the migration lock, both npm manifests, Prisma and TypeScript configuration, Vite and Railway configuration, index.html, public assets, application source, scripts/verify-database-identity.mjs and scripts/bootstrap-admin.ts. Generated Prisma files come from the build. Never upload a raw developer workspace containing local env files, TEST credentials, recovery copies, database clusters, logs, tests or private media. Use a clean release root outside dot-prefixed folders. Express can return 500 for the SPA fallback under a hidden parent even when health passes.

### Ordered migration review

1. **20261231000000_admin_inventory_publishing** adds nullable public slug, type and language, unique non-null slugs and false sold-out and image-approval defaults. Existing visibility and pricing stay intact. Verify product eligibility before opening traffic.
2. **20261231194903_test** is already in TEST history. Keep its exact name and bytes. It is schema reconciliation, not fixture data. It removes the homepageSections database default, converts admin_session.sess from JSON to JSONB and temporarily changes four financial delete rules from RESTRICT to SET NULL. Check session JSON casts and lock duration on the target restore. Keep all writers stopped until the last step succeeds. This migration alone is unsafe for release.
3. **20270101000000_show_visit_customer_details** adds visit presentation fields and copies the recurring name, venue, location, booth, public note and visibility to existing visits. Review inherited names and visibility, including historical direct links. Hide unwanted occurrences before release. Operational notes are excluded.
4. **20270101010000_restore_financial_delete_restrictions** atomically restores the previous RESTRICT rules on the three FundEntry references and OrderCorrectionChange.orderLineId. Prisma explicitly declares them. This prevents future deletion of referenced parents. It cannot reconstruct links already cleared by earlier deletes. Reconcile any suspect history with backups.

The local rehearsal restored a private PostgreSQL 17 TEST dump at migration 12, advanced it to the prior 34-migration baseline and then deployed the four migrations above. All original columns matched across 36 tables, including 13 products, with a synthetic session and visible and hidden visits. All four constraints were validated and restrictive. Prisma reported no schema difference. A repeat deploy applied nothing. This checks the migration sequence, not target traffic, size or historical data quality.

### Operator sequence

1. Verify the intended environment, private database identity, checksum history and pending migrations. Compare the target's finished _prisma_migrations entries to the exact release files. Stop on missing, failed or divergent history. Rehearse on a private restored backup of the intended target. Check the four constraints, customer visibility and session conversion. Confirm a tested restore point and rollback release.
2. Confirm the variables above, supported Node runtime, lockfile installation with build dependencies, private S3 objects and HTTPS domain. Keep all ADMIN_BOOTSTRAP_* variables absent for an existing account. Pause public traffic and stop writers including prior service instances, workers and scheduled jobs before migration. Railway pre-deploy alone does not stop the previous instance.
3. Once approved, run the configured Railway sequence above exactly once. Keep traffic closed on failure. Check migration status and all four validated delete rules before reopening. If migration fails, inspect which statements completed before attempting recovery. Restore the verified backup with the prior matching application if rollback is needed. Do not use reset, seed or blind retries.
4. Check health, direct page refreshes, catalog, approved media, published calendar, anonymous admin denial, authenticated sign-in and private records. Review inherited publications and any session loss before resuming traffic. Monitor health, logs and connection usage after reopening.

## PostgreSQL and data safety

Attach a standard Railway PostgreSQL service and configure both database variables as Railway references:

```text
DATABASE_URL=${{Postgres.DATABASE_URL}}
DIRECT_DATABASE_URL=${{Postgres.DATABASE_URL}}
APP_ENV=REAL
NODE_ENV=production
SESSION_SECRET=<at-least-32-random-characters>
APP_ORIGIN=https://your-production-domain.example
```

Do not copy the resolved password or private hostname into the repository. Railway resolves the references inside its network. The runtime and Prisma migration configuration both accept the standard PostgreSQL URL, and the existing database identity checks remain active for application startup and Prisma commands.

Local development remains unchanged: local `.env` and `.env.test` files provide their existing URLs, are ignored by Git, and are not used by Railway. `DIRECT_DATABASE_URL` remains preferred locally for compatibility with the existing Prisma development listener.

Never run these against production:

- `prisma migrate dev`
- `prisma migrate reset`
- `npm run test:setup`
- `npm run test:reset`
- `scripts/reset-business-data.ts`
- test seed scripts or any database reset/recreation command

Do not seed production automatically. Import or migrate existing REAL data only through a separately reviewed backup-and-restore plan.

## Image storage

Product images and site assets use the same `ProductImageStorage` interface with local-filesystem and private S3-compatible implementations. Use `local` for development and `s3` for Railway production. Railway application files are ephemeral, so production uploads must not use the local driver.

Buckets remain private. Product and site asset URLs continue to point at `/api/public/product-images/...` and `/api/public/site-assets/...`. Those routes verify that the key is assigned in PostgreSQL, read the object with server-side credentials, and serve the image only to an authenticated ADMIN with private, no-store caching. Bucket endpoints and credentials are never returned to the browser.

Existing local images are not migrated automatically. To migrate later, upload each file under `uploads/` to the bucket using the same relative object key stored in PostgreSQL, such as `products/42/<uuid>.webp` or `site-assets/primary-logo/<uuid>.png`. Verify the bucket copy before enabling `IMAGE_STORAGE_DRIVER=s3`. Keep the local files as a backup until every referenced image has been checked; no database key change is needed when the object keys are preserved.

## Admin authentication

The storefront, built assets and `/api/health` are public. Anonymous business reads are limited to GET/HEAD under `/api/public/catalog`, approved `/api/public/catalog-images/:slug/:revision` and `/api/public/shows` including published visit details. See [Phase 9](docs/storefront-rebuild.md#phase-9---mvp-launch-checklist) before release. Login and session checks retain their existing rules. Protected admin pages and business APIs require an active ADMIN session. Production sessions are stored in PostgreSQL and use the Secure, HttpOnly, SameSite=Strict, host-only `__Host-drc_session` cookie. Railway TLS terminates one proxy hop before Express; production therefore trusts exactly one proxy hop so secure cookies work without trusting arbitrary forwarding chains.

Before the first login, create the only initial owner account through the existing Railway pre-deploy hook. Temporarily add these secret variables to the normal application service:

```text
ADMIN_BOOTSTRAP_CONFIRM=CREATE_INITIAL_ADMIN
ADMIN_BOOTSTRAP_USERNAME=<chosen-owner-username>
ADMIN_BOOTSTRAP_PASSWORD=<chosen-strong-password-at-least-14-characters>
```

Redeploy once. After `prisma migrate deploy`, Railway runs `npm run auth:bootstrap-admin:if-configured` inside its private network and creates the initial ADMIN before the application starts. A successful run prints only the normalized username, never the plaintext password or password hash. The command refuses partial bootstrap configuration and refuses to create an account when any admin already exists.

After that deployment succeeds, remove all three `ADMIN_BOOTSTRAP_*` variables and redeploy. With those variables absent, the hook is inert. Do not commit or retain the bootstrap password. For a local database, the same guarded operation can be invoked explicitly with `npm run auth:bootstrap-admin` after supplying the three variables in the process environment.

Retired site, inventory, editorial, news and contact endpoints under `/api/public` return an empty no-store 404 before session lookup. Contact email delivery is disabled. Media paths under this prefix require ADMIN. Unknown unauthenticated internal `/api/*` requests return 401; authenticated requests to unknown endpoints return JSON 404 responses and are never rewritten to the React application.

## Web security

Authenticated writes use a session-bound synchronizer CSRF token supplied through `X-CSRF-Token`. The browser fetches it from `GET /api/auth/csrf` after login and keeps it only in memory. Login is the only state-changing auth route that does not require a CSRF token; it still requires an exact allowed `Origin`. All other `POST`, `PUT`, `PATCH`, and `DELETE` requests behind the admin API guard require both the expected origin and a valid token.

Helmet applies an enforced same-origin Content Security Policy, clickjacking protection, MIME sniffing protection, a strict referrer policy, and production HSTS. Admin pages, auth responses, and protected APIs use `Cache-Control: no-store`. JSON request bodies are limited to 256 KB; the existing validated image-upload path retains its separate 8 MB limit. Previously cached immutable images may remain available to old clients until expiry.

Before deploying this change, verify `APP_ORIGIN` matches the browser origin exactly when a custom domain is used. After deployment, verify public pages while signed out, log in at `/admin/login`, perform one reversible admin edit, log out, and confirm the browser returns to the login screen. In browser developer tools, confirm protected API responses include `Cache-Control: no-store`, public/admin HTML includes `Content-Security-Policy`, and no CSP violations appear during normal navigation.
