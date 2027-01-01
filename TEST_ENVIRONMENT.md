# Isolated TEST environment

The same React app, Express routes, Prisma schema, and business logic run in both environments. `npm run dev` proxies `/api` to port 3002 and has no TEST banner. `npm run dev:test` uses port 5174, proxies `/api` only to port 3003, and displays **TEST ENVIRONMENT — DISPOSABLE DATA** on every page. The TEST API refuses to start unless `APP_ENV=TEST` and `DIRECT_DATABASE_URL` names `double_rare_collectibles_test`. The REAL API refuses a TEST database name.

## Windows PowerShell: REAL

Use the existing `.env` for the real PostgreSQL connection. Start the existing database service if it is not already running.

Terminal 2:

```powershell
npx tsx src/server/server.ts
```

Terminal 3:

```powershell
npm run dev
```

Open `http://localhost:5173`. The REAL API is on port 3002.

## Windows PowerShell: recovered local TEST

The recovered data is **not disposable**. Ignore the generic disposable-data banner for this copy. Do not run test:reset, test-seed, purchasing integration tests or business resets here. The original setup script copies the REAL host and port and changes only the database name. That is unsafe on the local Prisma Dev listener, which maps both URLs to template1. Keep the existing identity checks enabled.

### Local recovery and isolation

The original default Prisma Dev data directory and its .pglite.pg17.bak sibling were preserved. PostgreSQL 17.5 (PGlite) opened a disposable copy only. Both public schemas were exported separately into the private, ignored .prisma/recovery73 directory. The TEST export was imported transactionally into a fresh native PostgreSQL 17.11 cluster listening only on 127.0.0.1:55473. Only the already-existing empty public schema creation and Prisma Dev private WAL capture triggers were omitted. No business table was cleared. All 11 table counts and all 12 migration entries matched after commit.

| Snapshot | Products | Orders | Lines | Batches | Sales | Fund entries | Shows | Visits | Admin accounts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Recovered double_rare_collectibles_test | 13 | 2 | 6 | 6 | 0 | 2 | 1 | 0 | Auth schema absent |
| PG17 template1 export only | 21 | 2 | 10 | 10 | 36 | 56 | 3 | 4 | 0 |
| Current local REAL template1 | 1 | 0 | Unchecked | Unchecked | 0 | Unchecked | Unchecked | Unchecked | 1 |

The old template1 export is a separate historical dataset. Do not merge it into TEST. TEST ends at 20260914160918_add_fund_location (12 migrations, 109 public columns). The older template1 ends at 20261110120000_supplier_credits (30 migrations). Both histories match repository checksums allowing Windows line endings. The active REAL listener remains localhost:51214/template1. The TEST-only .env.test sets both database URLs to the same named database on the separate cluster. The existing runtime adapter, session pool, Prisma configuration and identity verifier use this target when launched with .env.test. Keep REAL and TEST in separate shells and browser profiles because localhost cookies can overlap across ports.

### Completed local upgrade

After owner approval, the separate port 55474 rehearsal and then persistent TEST reached 36 migrations. The rehearsal is stopped. The pre-upgrade logical backup is in .prisma/recovery73/pre-upgrade-73.dump. All original business rows matched after upgrade, with 165 units received and no products published. Initial bootstrap created one TEST administrator only after checking the account count was zero. No reset or seed is needed.

The local TEST environment specifies APP_ORIGIN=http://localhost:5174. Use that exact host and port. The TEST admin credential is protected by Windows DPAPI for the creating Windows user and machine. From the repository root in a private PowerShell window, copy the password without printing it:

```powershell
$login = Import-Clixml .prisma/recovery73/test-admin.xml
$login.GetNetworkCredential().Password | Set-Clipboard
```

Sign in as test-admin at http://localhost:5174/admin/login. Clear the clipboard after pasting. Keep the encrypted file private and store the password in your password manager.

### Start or verify the database now

Run from the repository root in a fresh PowerShell window with no inherited database or APP_ENV overrides. The local server is persistent on disk and starts manually. Keep the private recovery folder, ignored environment files and local credentials outside version control. Copy backups to secure offline storage before moving or cleaning this workspace.

```powershell
$root = (Resolve-Path '.prisma/recovery73').Path
& "$root/pgsql/bin/pg_ctl.exe" -D "$root/test-data" status
if ($LASTEXITCODE -eq 3) {
    & "$root/pgsql/bin/pg_ctl.exe" -D "$root/test-data" -l "$root/test-server.log" -w start
}
if ($LASTEXITCODE -ne 0) { throw 'Check the isolated PostgreSQL server' }
node --env-file=.env.test scripts/verify-database-identity.mjs
if ($LASTEXITCODE -ne 0) { throw 'Stop: unexpected database' }
node --env-file=.env.test node_modules/prisma/build/index.js migrate status --config prisma7.config.ts
```

Expect double_rare_collectibles_test. Expect all 36 migrations to be current at the upgraded checkpoint. Do not run a bare Prisma command because dotenv defaults to REAL. The existing test reset requires the REAL port and is intentionally incompatible with this isolated listener.

### Start the TEST application

Terminal 1, after the checks above report a current schema:

```powershell
node --env-file=.env.test scripts/verify-database-identity.mjs
if ($LASTEXITCODE -ne 0) { throw 'Unexpected database' }
node --env-file=.env.test node_modules/prisma/build/index.js migrate status --config prisma7.config.ts
if ($LASTEXITCODE -ne 0) { throw 'Review pending migrations first' }
npm run server:test
```

Terminal 2, in the same project:

```powershell
npm run dev:test
```

Open http://localhost:5174 and confirm the TEST banner and API port 3003. Stop the API and UI with Ctrl+C before stopping this cluster:

```powershell
& ".\.prisma\recovery73\pgsql\bin\pg_ctl.exe" -D ".\.prisma\recovery73\test-data" -m smart -w stop
```
