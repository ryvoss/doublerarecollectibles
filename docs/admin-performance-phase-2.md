# Admin performance Phase 2

December 2, 2026

## A–B. Executive summary and Phase 1 continuity

Phase 2 introduces a session-scoped TanStack Query client for Admin, migrates all three planned waves, and routes business mutations to affected resource keys. Shared reads deduplicate in flight and fresh revisits reuse memory data. Quick New Order opens with zero API reads and Quick Sale stays independent of full sales or Show history. Funds retains a single refresh owner. Expense and editorial work leave inventory reads alone. Existing authoritative write paths remain in place. [Performance audit](admin-performance-audit.md) · [Phase 1](admin-performance-phase-1.md)

## C–E. Version, provider and cache security

The installed stable release is **@tanstack/react-query 5.108.4**, with query-core pinned by its package and the lockfile. Its React peer supports 18 and 19. The lazy Admin entry mounts `AdminQueryProvider`, which owns one stable QueryClient per authenticated boundary. Normal navigation, modal opening and report tabs reuse it. The public subtree does not load the query runtime through its entry path.

Logout and protected 401 retire the client, cancel its reads, clear query and mutation caches, and unmount the private shell. A throttled session check on window return compares the authenticated user and an opaque per-login cache marker. Identity or session replacement mounts a new QueryClient. The marker is a random value stored with the existing server session. It carries no credentials and does not participate in authorization. Preexisting sessions without a marker fall back to user identity until the next login. Old transport generations and retired cache helpers reject late completions. Client cancellation applies to reads and never implies rollback of submitted transactions.

The application continues using `adminFetch`, same-origin credentials, CSRF token coalescing, existing Origin and authorization middleware, and protected HTTP no-store. Private data is in memory. No persistent query cache or production query debug UI was added. [Auth transport](../src/client/adminFetch.ts) · [Root boundary](../src/RootApp.tsx) · [Provider](../src/client/queries/AdminQueryProvider.tsx) · [Auth routes](../src/server/routes/auth.ts)

## F–G. Keys and freshness

Keys use `["admin", resource, projection, ...scope]`. The factory normalizes search parameters, excludes irrelevant non-custom date inputs for Accounting, and uses separate keys for history, detail, stock projections, open Show options, and distinct filter scopes. Shared Inventory, Funds, catalog and listing definitions use common DTO types. Complex endpoint projections keep explicit typed consumers.

| Resource | Freshness baseline |
|---|---:|
| Inventory, packs, Funds, active visit, supplier credits and simulation stock | 15 seconds |
| Orders, Sales, Shows history, Accounting and scenarios | 45 seconds |
| Catalog, open sale options and Storefront projections | 120 seconds |
| Performance, profitability, Reinvestment and current position | 60 seconds |
| Snapshot history | Cached per interval while retained. Explicit entry for a missing interval, manual refresh/retry |

Inactive cache collection is five minutes. Stale active queries revalidate on a qualifying mount and on explicit invalidation. Global focus and reconnect refetch are disabled. A read can retry once for transport or 5xx failures. 401, 403 and other deterministic 4xx results do not retry. Mutations are not retried or queued offline by TanStack Query. Snapshot history disables automatic retries, mount refetch of retained data, focus and reconnect. Neither prefetch nor mutation invalidation runs it. [Query definitions](../src/client/queries/adminQueries.ts) · [Policies](../src/client/queries/queryClient.ts)

## H–K. Migration waves and remaining reads

| Wave | Implemented |
|---|---|
| 1 · Shared core | Dashboard, Inventory, Sales and Show workspaces share Inventory summary. Dashboard and Start Show share Funds. Products, Order forms, Sale forms and correction options share the catalog. Supplier credit panels share compatible history. Show lists, open sale options and active visits have separate projections. |
| 2 · Core pages | Products, Inventory/pack/batch reads, Orders history and selected order reloads, Sales history and profitability, Funds summary/activity, Shows list and visit/performance reads, and Accounting ledger now use the shared client. Confirmed order detail loads remain explicit so quick actions cannot fetch history. |
| 3 · Reports and other features | Overview and report tabs subscribe only to their relevant references and performance filters. Reinvestment caches each horizon. Business Health current position shares a read with Overview. Snapshot history uses a dedicated query. Storefront settings, editorial, Shows and product listings use shared reads. Both What-If scenario lists and simulation stock use independent keys. |

Standalone correction context and Order What-If detail still load on explicit open. Mutation previews, file uploads, auth checks and isolated edit state remain command or local flows. Complete histories, payload changes and pagination remain later work. Product/Funds/Inventory endpoints have one query fetching path across migrated consumers.

## L. Mutation invalidation

Only active affected queries reread immediately. Inactive matches are marked stale. The matrix includes confirmed cache writes as well as invalidation.

| Mutation | Cache update or revalidation |
|---|---|
| Product metadata or image | Confirmed catalog row or image, plus related storefront listings. Fields affecting eligibility, pricing or stock labels also invalidate Inventory, recommendations and current position. Case changes can reload the catalog to reconcile the matching Box. |
| Reorder point | Confirmed Inventory summary row and recommendations. Product detail has no separate consumer. |
| Draft Order and line/supplier edits | Confirmed draft or selected detail, with the cached list updated if present. Catalog only when product creation or the Case/Box cascade requires it. |
| Finalize Order and apply supplier credit | Selected detail/list, stock and inbound, posted Funds and Accounting, credit history, position and recommendations. |
| Receive / mark in transit | Order detail/list, Inventory and availability, position and recommendations. |
| Order correction | Order detail/list, inventory, Funds/Accounting, position and recommendations. |
| Order amendment / supplier credit settlement | Order detail/list, inventory, credits, position and recommendations. Funds and Accounting reconcile amendment cash/credit branches conservatively. |
| Sale or Show-sale correction | Sales, profitability and affected reports, inventory, Funds, Accounting, position and recommendations. Linked activity also updates Show/visit data. |
| Expense add/edit/void | Accounting ledger, Funds and position. A conflict can refresh ledger/Funds while retaining the draft. |
| Contribution or adjustment | Funds summary/activity, Accounting and position. |
| Show start/end and pack activity | Active visit and affected Show reports, pack snapshots/availability, stock and position where relevant. Closeout also refreshes accounting and balances. |
| Storefront merchandising, editorial or settings | Corresponding listing, public-facing catalog fields, editorial, site settings or public Show projection. Editorial does not invalidate finances or inventory. |
| What-If create/edit/delete | Confirmed scenario list update. Real stock changes mark simulation stock stale. |

Financial mutations continue to use server confirmation, existing duplicate-submit guards, and the authoritative API. Accounting uses `useMutation` and retains a separate read-error path. Other confirmed write handlers use the same invalidation and cache-update helpers. [Central invalidation](../src/client/queries/queryClient.ts)

## M–P. Refresh, forms and cancellation

The old per-screen `business-data-changed` listeners, shell refresh effect, request controllers and refresh counters were removed from migrated resources. A single provider bridge still accepts legacy notifications, including the performance fixture's broadcast, and excludes snapshot history. Production mutation handlers use scoped direct invalidation.

Same-key background reads keep previous content, controls and local forms mounted. A new date/filter key displays its own result or pending UI. Storefront listing edits live as draft field overrides over the cached projection. Starting Show defaults and scenario stock initialization avoid overwriting edited inputs on later reads. Mutation errors, confirmed writes, and failed revalidation have distinct feedback.

Query functions forward AbortSignal and reject responses after cancellation. Post-commit invalidation cancels even an initial matching GET before revalidation. Confirmed cache writes cancel competing reads. The auth generation prevents a late old 401 or CSRF request from invalidating its successor.

## Q–S. Request and bundle comparison

Counts below exclude auth and CSRF unless mentioned. The browser fixture used synthetic data and its clock to simulate freshness. Source-derived examples are identified explicitly.

| Scenario | Phase 1 | Phase 2 |
|---|---:|---:|
| Command Center cold GETs | 3 | 3 |
| Quick New Order opening | 0 | 0 |
| Quick New Order after confirmed draft, with catalog already cached | 1 | 0, source-derived |
| Quick Record Sale with fresh stock and catalog | 2 | 1 on first open, zero when Show options are fresh, browser verified first open |
| Start Show with fresh Funds | 3 | 2, browser verified no extra Funds read |
| Two simultaneous Inventory, Funds or catalog consumers | Independent readers | 1 per shared resource, browser verified |
| First Inventory page after Command Center | 2 | 1 pack read with fresh summary |
| Inventory revisit with stale data | 2 | 2 when both summaries are stale, retained data visible |
| Fresh Accounting revisit | 1 | 0 |
| Confirmed expense with Dashboard unmounted | Ledger read, zero unrelated Inventory | Ledger read, inactive Funds marked stale and zero unrelated Inventory |
| Cold Reports Overview | 6 | 5, catalog loads only on tabs that use its filter |

The production Vite comparison uses matching Phase 1 and Phase 2 builds. Sizes are Vite's decimal kB and gzip estimates.

| Asset | Phase 1 raw / gzip | Phase 2 raw / gzip | Change raw / gzip |
|---|---:|---:|---:|
| Lazy Admin JS | 378.04 / 88.89 | 405.72 / 98.71 | +27.68 / +9.82 |
| Shared entry JS | 281.69 / 85.39 | 283.36 / 85.93 | +1.67 / +0.54 |
| Admin and shared CSS | 168.58 / 30.17 | 168.58 / 30.17 | 0 / 0 |

Real-data save-to-ready, click-to-usable latency, input timing and heap use remain unmeasured. The tests confirm retained data and cache eviction without estimating production memory use. No verified TEST listener was available.

## T–V. Validation

- TypeScript project checks, production client/server build, synthetic performance and Show sale browser fixtures, and git diff --check passed. The configured application suite passed 249 tests with one isolated PostgreSQL case skipped.
- Query tests cover normalized keys, deduplication, inactive invalidation, explicit snapshot exclusion, confirmed-update cancellation, retirement and retry policy. Browser tests cover request counts, stale and fresh navigation, retained drafts, latest response wins, write success with failed revalidation, logout, HTTP 401 and session replacement.
- Existing financial tests cover FIFO/COGS, receiving, adjustments, corrections, amendments, supplier credits, expenses, Show packs, Business Health and Reinvestment. Existing security tests cover Admin authorization, CSRF, Origin, no-store, cookie behavior and production errors. The PostgreSQL purchasing/concurrency test remains skipped because the isolated database identity could not be verified. No production data was used.
- The dependency audit exited nonzero with 9 advisories in the existing dependency tree, including 1 critical, 6 high and 2 moderate. The lockfile change adds TanStack Query and its matching core only.

## W–Z. Files, limitations and release

Primary files include `src/client/queries/`, the Admin boundary and existing auth transport, migrated Admin pages and modal components, the auth route and session type, the package manifest/lockfile, and the browser and query regressions. See the [query developer guide](admin-query-guide.md) for examples and policy.

Application and API should be released together to enable per-login scope markers. Restart the local API after the auth route change. There are no database migrations in this phase. No deployment or Phase 3 work was started.

For Phase 3, measure input-to-paint and production render commits with representative authenticated data. Prioritize Show-day workflow rendering and the remaining section-level loading gaps. Keep bundle splitting, pagination and snapshot execution on their existing roadmap phases.
