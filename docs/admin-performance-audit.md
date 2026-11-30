# Double Rare Collectibles Admin performance audit

November 29, 2026

## A. Executive summary

Command Center quick actions load entire order and sale histories before showing their forms. Several saves reload whole page datasets and hide existing content. Business Health history performs a database write on GET, while startup and a broad mutation hook also perform the underlying calculation. These are confirmed execution paths. Their contribution to real-data latency remains unmeasured.

A fresh production client build measured **654,144 bytes of initial Admin JavaScript** and **168,590 bytes of CSS**. Synthetic Chrome checks confirmed that Reports isolates date-filter requests and handles stale responses correctly, while a business refresh still repeats the broad reference batch. Start with quick-action dependencies, Funds refresh ownership, and retaining content after successful saves. In parallel, establish parity tests for snapshot capture before changing it.

## B. Architecture and data flow

React 19 and TypeScript run through Vite 8. Express 5 uses Prisma 7 with the PostgreSQL adapter. PostgreSQL → Prisma/service calculations → Express JSON → adminFetch or fetchReportData → component state → React UI. Reports Overview also assembles overlapping position information client-side. Vite proxies to Express on 3002/3003. Railway builds both tiers, runs guarded migrations and optional Admin bootstrap pre-deploy, then checks /api/health. [Vite](../vite.config.ts#L11) · [Railway](../railway.json) · [Prisma](../src/server/prisma.ts#L7)

Production protects Admin HTML before serving it. RootApp then checks /api/auth/session before mounting the lazy Admin chunk. Passport reads PostgreSQL-backed sessions and resolves the user through Prisma. Prisma and sessions use separate pools. adminFetch sends same-origin credentials, coalesces CSRF-token reads, and clears its token on auth loss/logout. Admin resource reads have no shared cache or general in-flight deduplication. reportApi wraps transport/errors and can forward AbortSignal. Admin page state is mostly local useEffect/useState. PublicCatalog is a separate storefront Context with freshness-based focus handling. [RootApp](../src/RootApp.tsx#L58) · [Transport](../src/client/adminFetch.ts#L13) · [Session store](../src/server/auth/session.ts#L13) · [Passport](../src/server/auth/passportFactory.ts#L63) · [Reports client](../src/client/reportApi.ts#L30) · [PublicCatalog](../src/client/public/PublicCatalog.tsx#L5)

Page navigation conditionally mounts one page in a persistent shell. Revisits generally discard prior local state and data. Shell inventory and its event listener remain mounted off-dashboard. React StrictMode can replay mount effects in development. Aborting a client request can protect client state after the request has reached the server. [Shell effect](../src/App.tsx#L200) · [Page mounts](../src/App.tsx#L423) · [Entry](../src/main.tsx#L8)

## C. Measured baseline

| Production frontend asset | Raw bytes | Gzip bytes | Brotli bytes |
|---|---:|---:|---:|
| Shared entry JS, including eager public code | 281,699 | 84,593 | 72,858 |
| Admin App JS | 372,445 | 87,101 | 68,363 |
| Initial Admin JS total | 654,144 | 171,694 | 141,221 |
| Shared entry CSS | 39,323 | 7,527 | 6,552 |
| Admin CSS | 129,267 | 22,543 | 18,846 |
| Initial Admin CSS total | 168,590 | 30,070 | 25,398 |
| Separate public News JS | 2,653 | 1,159 | 987 |

Built current client source with Node 24.21.0 and Vite 8.2.2 into an OS temporary directory, with source maps enabled. The JS counts include the source map reference comment. Compression uses Node zlib defaults per asset, excludes source maps, and describes potential transfers independently of deployed HTTP encoding. Vite finished in 386 ms, a build-time measurement.

The existing headless Chrome fixture passed with synthetic data and no database access. It verified one initial GET per Reports reference resource, zero additional reference requests across two filter changes, one additional read per reference resource after a business event, abortion of the obsolete performance request, latest-response wins, and error/retry recovery. Editorial save issued zero additional shell inventory GETs. Public catalog fresh focus issued zero, stale focus issued one, and simultaneous focus/visibility issued one. The fixture measures request behavior, without navigation or input timing. [Chrome fixture](../scripts/verify-performance-quick-wins.mjs)

## D–E. Page findings and API inventory

Expected production-style GET counts from source exclude auth and assume the shell is mounted except on initial Dashboard. The first protected write can add a CSRF GET. Paths are relative to /api. Revisit generally repeats the mount reads. Relative payload cost follows the query shape and remains unmeasured in bytes.

| Surface | Initial and interaction requests | Work, loading and reuse |
|---|---|---|
| Dashboard / Command Center | 4 initial: health and inventory, then funds/summary and shows/active-visit. Revisit generally repeats the two child reads. Quick Order +2, Quick Sale +4. | Health/inventory initially gate child mounts. Inventory totals reduce all summary rows. Remove the operational dependency on health, mount independent panels early, and reuse shared inventory/Funds data. [Shell](../src/App.tsx#L200) · [Dashboard](../src/App.tsx#L493) |
| Products | 1 products. Create, edit, archive, restore refetch catalog. Product-specific image upload/delete. | Full list branch displaces controls while loading. Filtering/grouping renders in the list. Patch the confirmed product and refresh only dependent options/list keys. [Products](../src/App.tsx#L691) · [Product save](../src/client/components/ProductModal.tsx#L207) |
| Orders / Receiving | 2 parallel orders + products, then supplier credits on the full page. Quick Order also reads both lists. Draft/line edits, finalization, transit, receiving, correction and amendment can reload both lists. Inline product flow can separately read products. | Full detail graph on list, local filters/totals and page-wide loading. Keep editor mounted and split list/detail/form dependencies. [Order loader](../src/client/pages/OrdersPage.tsx#L250) · [Refresh callbacks](../src/client/pages/OrdersPage.tsx#L469) · [Catalog fallback](../src/client/pages/OrdersPage.tsx#L2261) |
| Supplier management | Orders hosts Supplier Credits GET orders/supplier-credits. CreditFunding separately reads the same endpoint on mount. Supplier assignment POST, amendment preview/commit POST, credit application via finalize. | Full credit and application history for one supplier's eligibility. Share the read and later split eligibility from history. [Purchasing UI](../src/client/components/OrderPurchasing.tsx#L13) · [Credit API](../src/server/routes/orders.ts#L231) |
| Inventory / packs | 2 parallel inventory + pack-pools/inventory. Selected product adds inventory/:id. Breakdown has debounced preview POST and commit POST. Reorder point PATCH. | Abort protection is present. Refresh can hide inventory/pack content and reload both after reorder changes. Retain data and use the confirmed reorder value. [Inventory](../src/client/pages/InventoryPage.tsx#L116) · [Preview](../src/client/pages/InventoryPage.tsx#L380) |
| Sales / Product Profitability | 4 parallel sales + products + inventory + shows, including compact workflow. Profitability view adds sales/product-performance. Linked correction reads sale correction detail, then catalog as needed. | History filters and totals are local. Save increments Sales refresh and emits event. Compact form contests bandwidth with unused history. [Sales loader](../src/client/pages/SalesPage.tsx#L247) · [Save](../src/client/pages/SalesPage.tsx#L392) · [Profitability](../src/client/pages/ProductProfitability.tsx#L40) · [Correction](../src/client/components/ShowSaleActions.tsx#L47) |
| Shows / Active Visit | 1 shows. Selected Show performance on demand. Visit detail + performance in parallel. Dashboard Start waits on shows then reads packs/available and funds/summary in modal. Active workspace adds detail/performance and operational packs/inventory. | Start can create then begin. Pack transfer, quick sale, correction and finalization add writes and refreshes. Scope loading to workspace and share recurring Show options independently of history. [Shows](../src/client/pages/ShowsPage.tsx#L53) · [Visit reads](../src/client/pages/ShowsPage.tsx#L249) · [Active workspace](../src/client/components/ActiveShowPanel.tsx#L419) · [Start modal](../src/client/components/ActiveShowPanel.tsx#L935) |
| Funds | 1 funds/summary. Activity opens funds/entries. Contribution or adjustment POST calls direct refresh and then sends event to the same listener. | Summary/activity states are separate, but duplicate and overlapping reads remain. Share summary with Start Show. [Funds](../src/client/components/FundsPanel.tsx#L298) · [Save](../src/client/components/FundsPanel.tsx#L1454) |
| Accounting | 1 accounting/ledger by range. Range/event refresh one ledger. Expense add/edit/void POST/PATCH/DELETE. Summary and expense history routes are separate and absent from initial UI load. | Default date-bounded, All Time unbounded. Loading hides KPIs/rows while filters remain. Keep range and visible data. [Page](../src/client/pages/AccountingPage.tsx#L16) · [API](../src/server/routes/accounting.ts#L15) |
| Reports Overview / Sales / Inventory / Shows | 6: inventory, funds/summary, products, shows, reports/business-position and reports/performance. Filters repeat performance only. Event repeats all six. | All reference data gates core metrics. Section changes can repeat identical performance URLs. Use section-specific projections and independent statuses. [Reports](../src/client/pages/ReportsPage.tsx#L152) |
| Business Health | 2 parallel reports/business-position and reports/business-position-snapshots?interval=… on mount, interval or event. | Position calculated twice by server. History GET writes. Scope interval requests and their loading to history. [Health](../src/client/pages/BusinessHealthPage.tsx#L33) · [API](../src/server/routes/reports.ts#L15) |
| Investment Opportunities / Reinvestment Insights | 1 reports/reinvestment?horizon=… on entry, horizon change and event. | Every horizon refetches underlying facts and hides the result while waiting. Existing AbortSignal is useful. [UI](../src/client/pages/ReinvestmentInsights.tsx#L51) · [Loader](../src/server/reporting/loadReinvestment.ts#L17) |
| Sales What-If | 1 what-if-scenarios; workspace adds what-if-scenarios/inventory. Scenario save can retrigger stock read via lines dependency. | Confirmed save/delete patch local list. FIFO simulation runs across all edited lines. Scope to affected product and quantity. [What-If](../src/client/pages/WhatIfPage.tsx#L24) |
| Order What-If | 1 what-if-scenarios/orders with lines. Create/edit/delete update list locally after confirmation. | Dirty-check serialization and landed-cost analysis run on editor updates. Profile many-line drafts before changing. [Order editor](../src/client/pages/OrderWhatIfPage.tsx#L34) · [API](../src/server/routes/orderWhatIfScenarios.ts#L26) |
| Storefront Manager | 1 site. Shows tab adds site/shows. Categories, Announcements and News each read site/content + products/public-listings. Listing and bulk image modals independently load listings. | Settings, assets, Shows and editorial have scoped writes. Tab key recreates editor and its draft state. Share necessary read-only options and aim for per-row save indicators. [Manager](../src/client/pages/PublicSiteManagerPage.tsx#L81) · [Editorial](../src/client/components/StorefrontContentManager.tsx#L33) · [Bulk upload](../src/client/components/BulkProductImageUpload.tsx#L74) |

## F. Duplicate, unnecessary and obsolete requests

- Opening Quick Sale repeats inventory already held by the shell and fetches all Sales. Quick Order fetches all Orders. Funding can repeat the mounted credit panel's GET, and Funds saves can reload summary/activity both directly and through the event. [Quick modals](../src/App.tsx#L463) · [Credit consumers](../src/client/components/OrderPurchasing.tsx#L13) · [Funds listener](../src/client/components/FundsPanel.tsx#L375)
- Shell inventory refreshes even off-dashboard, so the shell and a mounted Inventory/Reports view can fetch the same resource after a mutation. Credit, active Show and report consumers respond broadly while mounted. Editorial save already avoids this fan-out. [Shell](../src/App.tsx#L260) · [Reports](../src/client/pages/ReportsPage.tsx#L152) · [Fixture](../scripts/verify-performance-quick-wins.mjs)
- Startup sequence is auth → Admin chunk → shell data → Dashboard child reads. Orders awaits orders/products before credit panel mounts. Start Show delays modal dependencies until Shows resolves, and correction conditionally loads catalog after detail. Start independent required reads together or use available cached options. [RootApp](../src/RootApp.tsx#L58) · [Start Show](../src/client/components/ActiveShowPanel.tsx#L570) · [Correction](../src/client/components/ShowSaleActions.tsx#L47)
- Orders, Funds, shell inventory, credit and Active Show loads lack uniform cancellation/request identity checks. Older results can plausibly overwrite newer ones in overlapping reads. Reports, Inventory, Sales, Accounting and Reinvestment already use AbortSignal in major loaders. Business Health guards stale effects but its calls omit the signal. [Orders](../src/client/pages/OrdersPage.tsx#L250) · [Active Show](../src/client/components/ActiveShowPanel.tsx#L419) · [Health](../src/client/pages/BusinessHealthPage.tsx#L33)
- Ordinary typing is local. Date/filter changes can fire reads immediately and Inventory preview uses debounce plus abort. No general Admin focus refetch or explicit document reload was found. React remounts explain some reload-like transitions. [Preview](../src/client/pages/InventoryPage.tsx#L380) · [Accounting](../src/client/pages/AccountingPage.tsx#L18)

## G. Rendering and input responsiveness

The source identifies plausible hot paths. Record input-to-next-paint and commit cost with representative line and row counts before rating their latency.

- Sales What-If repeats batch date conversion, inventory lookup and FIFO for all lines after line changes. Index and normalize inventory once. Cache quantity-dependent COGS for price-only changes. [Simulation](../src/client/pages/WhatIfPage.tsx#L38)
- Sales and Active Show have large editor/workspace and history surfaces. Keep draft updates local and avoid recalculating stable stock options. Profile quantity entry, product pickers and pack edits. [Sales](../src/client/pages/SalesPage.tsx#L331) · [Active Show](../src/client/components/ActiveShowPanel.tsx#L1850)
- Reports Inventory performs a find for each row and rankings sort separate arrays. Use a productId lookup and stable ranked results. Profile Products filtering and Orders derived totals before adding deferred search or splitting table renderers. [Reports](../src/client/pages/ReportsPage.tsx#L196) · [Orders](../src/client/pages/OrdersPage.tsx#L312) · [Products](../src/App.tsx#L679)
- Ledger and listing tables can render many rows. Page growing histories first. Profile large listing edits before isolating row updates or adopting virtualization. [Accounting](../src/client/pages/AccountingPage.tsx#L39) · [Listings](../src/client/components/PublicListingManager.tsx#L86)

## H. Loading and saving

- Mount titles, navigation and safe actions immediately. Place section-sized skeletons in initial tables, KPIs and visit panels. Dashboard currently gates child mounts. Orders and Products use page-wide messages. [Dashboard](../src/App.tsx#L525) · [Orders](../src/client/pages/OrdersPage.tsx#L352) · [Products](../src/App.tsx#L797)
- Keep last good data visible with a subtle status during background refresh. Reports, Business Health, Reinvestment, Inventory and Accounting hide results on loading or error. On filter change, identify retained data by its prior scope or use a scoped placeholder. Preserve filter values and scroll. [Reports](../src/client/pages/ReportsPage.tsx#L209) · [Health](../src/client/pages/BusinessHealthPage.tsx#L51) · [Reinvestment](../src/client/pages/ReinvestmentInsights.tsx#L70) · [Inventory](../src/client/pages/InventoryPage.tsx#L189) · [Accounting](../src/client/pages/AccountingPage.tsx#L39)
- Keep saving status on the affected button/form/row and distinguish committed save from refresh failure. Orders reload unmounts the editor subtree and compact Order returns null while loading. Keep drafts alive through refresh. Navigation currently remounts page-local controls by design. Refresh-induced scroll movement needs a browser trace. [Orders](../src/client/pages/OrdersPage.tsx#L352)
- Scope detail loading and retry to batch detail, visit performance or Funds activity. Preserve prior data after a transient failure while the session remains valid. [Inventory detail](../src/client/pages/InventoryPage.tsx#L146) · [Visit](../src/client/pages/ShowsPage.tsx#L254) · [Activity](../src/client/components/FundsPanel.tsx#L337)

## I–J. Mutation behavior and proposed invalidation

Update from the successful response where complete. Refresh visible keys matching these scopes and mark inactive matches stale. Include the affected date ranges and record IDs. The current app uses the local reloads and broad listeners summarized below.

| Mutation | Current flow | Proposed affected resources |
|---|---|---|
| Product create/edit/archive/restore | Reload products, hiding controls. Broad snapshot hook captures most product writes. | Product list/detail/options. Add inventory, storefront or current position for fields affecting stock eligibility, valuation or display. |
| Draft order create/edit/line changes | Normal page reloads orders and products. Broad snapshot hook also covers draft writes. | Order list/detail. Catalog only if a product changed. |
| Supplier assignment | Order reload. | Order list/detail and the new supplier's eligible credit scope. |
| Finalize order and apply credit | Reload both lists and emit event. | Order list/detail, inventory and inbound, Funds and Accounting where posted, affected credits, current position. |
| Transit / receive | Reload both lists and emit event. | Order list/detail, affected inventory/batches, position and receipt-sensitive recommendations. Funds/Accounting only for a posting. |
| Correction / amendment | Preview and commit, then list reload and applicable event. | Order/detail, affected inventory, Funds/Accounting/credits as settlement dictates, position and affected recommendations. |
| Record sale / correct Show sale | Sales reloads four resources. Event refreshes mounted panels. Correction can refresh visit details. | Sale list/detail, affected FIFO stock and packs, Funds, Accounting, profitability/report periods, linked visit, current position and recommendations. |
| Expense add/edit/void | Close after success, emit event, ledger plus persistent shell refresh. | Accounting ledger/summary/history; Funds and current position when posted cash changes. |
| Funds contribution/adjustment | Direct summary/open activity refresh followed by event. | Funds summary/activity, Accounting, current position and dependent Show balances. |
| Start Show / Show metadata | Start can create then begin and refresh workspace. Metadata refreshes Show data. | Active visit, Shows list and visit detail. Start also affects Singles valuation and pack assignment where applicable. Metadata affects respective labels/public projection. |
| End Show / pack transfer or conversion | Event and workspace reloads. | Visit state, packs and affected stock, Funds/Accounting where reconciled, current position and Show/pack performance. |
| Reorder point | Local update and broad event. | Product/detail, inventory display and recommendations. |
| Storefront content/settings/listings/assets | Local response or scoped reload. Editorial save avoids shell refresh in fixture. | Corresponding configuration, editorial, listings, image or public Show projection. |
| What-If create/edit/delete | Confirmed local list updates. Sales workspace can reread stock after scenario save. | Scenario list/detail. Real stock changes invalidate simulation stock. |

[Product callbacks](../src/App.tsx#L1208) · [Order writes](../src/client/pages/OrdersPage.tsx#L1111) · [Expense writes](../src/client/pages/AccountingPage.tsx#L25) · [Show starts](../src/client/components/ActiveShowPanel.tsx#L1303) · [Editorial saves](../src/client/components/StorefrontContentManager.tsx#L55)

## K–L. Prisma, PostgreSQL and payloads

Query shapes below are source-confirmed. Actual query count, duration, index usage, and plan bottlenecks remain unmeasured. A Prisma call count differs from SQL statement count. Promise.all inside one interactive transaction shares its connection.

| Surface | Current shape | Candidate improvement |
|---|---|---|
| Orders, corrections, amendments, receipts | Entire list uses the detail include: full products, Funds, credits, correction and amendment changes, receipt events and allocation IDs. Transit/correction lock and reread the Order and receiving performs per-line operations. Draft number generation reads existing order numbers. | Return paged list summaries, fetch selected detail on demand and select existence/counts where sufficient. Measure per-line work before batching. Evaluate number generation separately with concurrency and uniqueness coverage. [Include](../src/server/routes/orders.ts#L41) · [List](../src/server/routes/orders.ts#L210) · [Receiving](../src/server/routes/orders.ts#L815) · [Amendments](../src/server/services/orderAmendments.ts#L61) |
| Sales, SaleLine and SaleAllocation | Unbounded list includes Show/visit, full product and FIFO allocations on each line. | Return bounded summaries with canonical stored totals, then load detail and allocation history on demand. Profile write transactions separately before changing FIFO allocation work. [List](../src/server/routes/sales.ts#L660) · [Write](../src/server/routes/sales.ts#L91) |
| InventoryBatch and InventoryReceiptEvent | Summary walks batches and their allocation costs. Selected detail includes receipt and correction history. Pack preview loads candidate batches. | Separate operational summary from history. Consider aggregated cost inputs and filtering exhausted batches after proving rounding, inbound and legacy parity. [Summary](../src/server/routes/inventory.ts#L26) · [Detail](../src/server/routes/inventory.ts#L153) · [Packs](../src/server/routes/packPools.ts#L85) |
| Shows and business reports | Shows embeds visits. Performance loads sales, Show/visit and pack data. Begin/finalize perform per-pack work and Funds reconciliation. | Thin Show options and lazy visit history. Use bounded performance scopes and narrow projections. Measure pack transaction sizes and SQL before changing write sequencing. [Shows](../src/server/routes/shows.ts#L50) · [Finalize](../src/server/routes/shows.ts#L1370) · [Performance](../src/server/routes/reports.ts#L54) |
| Funds and supplier credits | Funds summary already groups in SQL. Activity requests entries without a UI date scope. Credit list loads all applications and writes use guarded per-credit updates. | Bound activity by date/id with a stable cursor. Split credit eligibility from audit history and retain guarded updates. [Funds summary](../src/server/routes/funds.ts#L178) · [Activity](../src/server/routes/funds.ts#L263) · [Credit settlement](../src/server/services/supplierCredits.ts#L30) |
| Products, scenarios and Storefront | Full catalog for ID/name option consumers. Scenario lists include lines. Editorial reload repeatedly requests listing metadata across kinds. | Use compact selectors, shared metadata, and scenario list/detail projections when history warrants. [Products](../src/server/routes/products.ts#L133) · [Scenarios](../src/server/routes/whatIfScenarios.ts#L150) · [Editorial](../src/client/components/StorefrontContentManager.tsx#L33) |

Quick actions can each omit one entire historical response per opening. Bounded lists can omit nested children for every unopened record. Savings in KB or percentages require representative decoded JSON and HTTP transfer samples.

**Index candidates to validate against the actual catalog and plans.** Sale(saleDate, id), SaleLine(saleId), SaleLine(productId, saleId), SaleAllocation(saleLineId), SaleAllocation(inventoryBatchId), and Sale(showVisitId, saleDate, id) for filtered Show sales. Consider Order(orderDate, id) or Order(status, orderDate, id) for pagination, FundEntry(transactionDate, id) for cross-source ledger ranges, and OrderAmendment(settlementType, createdAt) for Accounting. Validate an InventoryBatch(productId, createdAt, id) candidate against the actual FIFO predicate and join ordering before using it. Existing indexes include receipt events by batch/date, Funds by source/date, ShowVisit by Show/date and status, expenses by date and order histories by order/date. Only consider a positive RECEIVED partial index if existing receipt plans show enough residual scanning. Test write overhead and selectivity before any index changes. [Schema](../prisma/schema.prisma#L278) · [Funds indexes](../prisma/schema.prisma#L587) · [Expense index](../prisma/schema.prisma#L778)

## M. Business Health and snapshots

Current position runs a Repeatable Read transaction for Funds balances, eligible products and batch/pack costs, Show valuations and remaining supplier credits. It sorts candidate valuations in JavaScript. History GET awaits calculate-and-upsert, loads all snapshots, then applies interval handling. Mount and interval change call current and history together, causing duplicate calculations. Reports Overview also asks for position plus overlapping Funds/inventory/Show inputs. [Position](../src/server/services/businessPosition.ts#L66) · [Upsert](../src/server/services/businessPosition.ts#L114) · [History](../src/server/routes/reports.ts#L15)

Startup awaits capture before listening. Hourly capture and the post-response successful-write hook also run it. The hook matches broad prefixes, including successful draft, status and POST preview paths under them. Work after the response can still compete for the same database connections. Overlapping calculations and upserts lack a generation guard, so an older calculation may plausibly overwrite a newer one. [Post-response hook](../src/server/server.ts#L83) · [Startup](../src/server/server.ts#L158)

Separate read-only history from capture and isolate history interval requests from current. Trigger capture on relevant committed changes and via explicit scheduling. Coalesce overlapping captures and run again when new relevant commits arrive during a calculation. Define ordering across workers if multiple replicas can capture. Preserve daily semantics and the current day boundary until deliberately reviewed. Validate startup readiness separately from capture availability. Any ordered SQL valuation projection should preserve timestamp fallback and tie behavior.

## N. Accounting

The default ledger returns summary in the same response. Date filters run in Prisma predicates with an inclusive start and exclusive following day for the end. All Time removes those predicates. Both ledger and summary call the same loader, so requesting both duplicates calculation and ledger construction. Expense history separately includes revisions and FundEntries. Add/edit/void uses Serializable transactions and emits the general event. [Accounting routes](../src/server/routes/accounting.ts#L15) · [UI](../src/client/pages/AccountingPage.tsx#L16)

The loader reads sales with lines and allocations, Funds with order/credits/correction/amendment links, expenses and credit amendments, then folds and sorts rows in JavaScript. The relationships support reconciliation, with broad includes carrying unused columns. Start with narrow projections. Page rows using existing deterministic order and compute full filtered-scope summaries independently of page length. Preserve cent arithmetic, stored FIFO costs, correction folding, void handling, cash movement and non-cash supplier credit treatment. [Loader](../src/server/reporting/accounting.ts#L8)

## O. Investment Opportunities

Two bulk Prisma reads cover eligible products/batches/first receipt facts and SaleLines in a bounded 90-day window. There is no explicit per-product database query loop or lifetime sales read. The loader groups lines in JavaScript, reuses Show product financial aggregation for the recent 30 days, verifies allocations against stored costs, and scores each product. A horizon change repeats the same historical and stock fact reads. [Loader](../src/server/reporting/loadReinvestment.ts#L17) · [UI](../src/client/pages/ReinvestmentInsights.tsx#L51)

Extract horizon-independent facts scoped to as-of date and relevant stock/sales state. Reuse facts for scoring across horizons. Test grouped 30-day/prior-60-day sums, distinct transaction/day counts, earliest receipt and latest qualifying sale only after measuring nested relation SQL and plans. Preserve ranking, allocation reconciliation and fail-closed behavior.

## P. Bundle, navigation and network

RootApp eagerly loads public site code and the login screen. Admin is lazy at RootApp, with major pages statically imported from App and nested reports/planning built into that chunk. Largest mapped Admin sources by original size were ActiveShowPanel (110 KB), OrdersPage (92 KB), SalesPage (56 KB), FundsPanel (49 KB), App (40 KB), ReportsPage (33 KB), and InventoryPage (33 KB). These sizes describe source content. React DOM is the largest shared mapped source. No obvious duplicate React runtime appeared in the source map/chunk layout. Split public entry and infrequent Admin route groups, starting with Reports/planning and Storefront Manager. Keep show-day tools readily available and selectively prefetch after authentication or on intent. Measure parsing, evaluation and data waiting independently. [Root](../src/RootApp.tsx#L1) · [Admin imports](../src/App.tsx#L1)

Express caches hashed assets immutably and revalidates HTML, with private Admin HTML and API no-store. No Express compression middleware is configured. Railway response encoding and deployed headers are unverified. Public versioned S3 proxy responses are immutable, with storage fetch/stream work on misses. Measure image sizes, cache hits, pool utilization, query/auth overhead and replica connection totals before tuning. [Static assets](../src/server/services/frontendStatic.ts#L4) · [Middleware](../src/server/server.ts#L65) · [Public images](../src/server/routes/public.ts#L25) · [S3](../src/server/services/productImageStorage.ts#L269)

## Q. Server state, security and financial correctness

Adopt TanStack Query or an equivalent session-scoped memory cache incrementally. Keep adminFetch for authentication and CSRF, and forward AbortSignal through typed query functions. Suggested normalized key families, each under an admin prefix:

- catalog/options, products/list with filters, products/detail by ID
- orders and sales/list by filters and cursor, detail by ID
- inventory/summary, detail by product, pack-pools by scope
- funds/summary and entries by scope, shows/options, active, visit and performance
- supplier-credits/eligible by supplier, history by scope
- accounting/ledger and summary by normalized range, expense-history by ID
- position/current and history by interval, reports/performance by filters and investment-facts by as-of scope
- site/configuration, listings and editorial, plus independent What-If scenario list/detail

Use same-key in-flight deduplication, deliberate freshness by resource, background revalidation, cancellation and selective prefetching. Preserve existing rows through pagination and refresh. Avoid automatic focus revalidation on every resource. Update caches with successful writes and invalidate matching keys. Migrate shared Dashboard/quick-action inventory, options and Funds first, then Orders/Sales and Reports. Remove redundant local caches, refresh counters, and event listeners as each resource migrates. Main risks are incomplete scope keys, stale eligibility, double refresh during transition, and stale server data resetting a draft. Complexity is medium when introduced incrementally.

Keep cache in memory for the authenticated session. Cancel and clear it on logout, 401 or session replacement, guarding against old callbacks. Preserve private HTTP no-store, authorization, CSRF, Origin validation, safe errors and secure sessions. Independent description, visibility, reorder-point and editorial edits can use reversible optimistic updates with rollback and conflict handling. Use fast server-confirmed cache updates for Sales, FIFO/COGS, Funds, Expenses, Orders, Receiving, Supplier Credits and Show finalization. Preserve atomicity and immutable audit history. Avoid automatic mutation retries where commit status is unclear.

## R. Prioritized backlog

| Priority | Evidence and root cause | Proposal and benefit | Complexity, risk and dependencies |
|---|---|---|---|
| Critical | History GET performs capture and duplicates position calculations. Startup awaits capture. [Reports](../src/server/routes/reports.ts#L15) · [Startup](../src/server/server.ts#L158) | Read-only history and ordered, coalesced capture reduce redundant work and improve readiness isolation. | Medium–high. Financial and snapshot ordering risk. Requires parity tests. |
| High | Quick actions use history loaders. [Orders](../src/client/pages/OrdersPage.tsx#L250) · [Sales](../src/client/pages/SalesPage.tsx#L247) | Scope reads to form dependencies so modals open with less data and fewer dependencies. | Medium. Test fixed Show/date, options, stock and normal page interaction. |
| High | Event fan-out, Funds duplicate, repeated credit GET. Reports fan-out reproduced. [Shell](../src/App.tsx#L260) · [Funds](../src/client/components/FundsPanel.tsx#L375) · [Credits](../src/client/components/OrderPurchasing.tsx#L13) | One read per shared key and targeted invalidation shorten mutation-to-ready paths. | Medium. Needs session boundaries and resource mapping. |
| High | Loading branches remove existing metrics, tables and Orders editor. [Orders](../src/client/pages/OrdersPage.tsx#L352) · [Reports](../src/client/pages/ReportsPage.tsx#L211) | Keep visible data and drafts through revalidation. | Medium. Label scope changes and clear expired-session data. |
| High | Unbounded detail graphs and Accounting All Time. [Orders](../src/server/routes/orders.ts#L210) · [Sales](../src/server/routes/sales.ts#L660) · [Accounting](../src/server/reporting/accounting.ts#L8) | Bound transfers with summary/detail DTOs and cursor pagination. | Medium–high. Requires totals and historical data parity. |
| Medium | Missing guards on Funds/Active Show/Orders reads, with stale-display risk. [Funds](../src/client/components/FundsPanel.tsx#L298) · [Active Show](../src/client/components/ActiveShowPanel.tsx#L419) | Abort obsolete reads and guard commits by key/request identity. | Low–medium. Preserve 401 handling and write semantics. |
| Medium | Reinvestment horizon repeats identical fact loads. [Loader](../src/server/reporting/loadReinvestment.ts#L17) | Reuse facts and keep scoring parity, shortening horizon switches. | Medium. Depends on correct as-of and invalidation boundaries. |
| Medium | 654 KB raw initial Admin JS, with eager page imports. [App](../src/App.tsx#L1) | Split heavy groups to reduce initial download and parsing. | Medium. Measure added waterfalls and prefetch value. |
| Medium | What-If recomputes all line simulations on edit. Input impact unmeasured. [What-If](../src/client/pages/WhatIfPage.tsx#L42) | Reuse normalized FIFO facts and separate quantity from price derivation. | Low–medium. Profile first and verify scenario parity. |
| Low | Possible plan, pool or image gains. Runtime impact unmeasured. [Session](../src/server/auth/session.ts#L13) · [Images](../src/server/routes/public.ts#L56) | Use verified SQL plans, pool metrics and transfer headers to decide. | Variable. Requires safe representative environment. |

## S. Roadmap and targets

1. Scope quick-action reads and remove Funds self-refresh duplication. Keep panel content visible after save.
2. Introduce session-scoped shared server state, cancellation, normalized keys and targeted invalidation.
3. Standardize initial placeholders, retained background data, form/row pending indicators and scoped retry.
4. Begin snapshot parity tests alongside Phase 1. Then separate capture/read, narrow API projections, paginate historical lists and validate candidate indexes.
5. Split major route groups and selectively prefetch based on navigation evidence.
6. Extend synthetic request assertions and capture production-style browser and SQL traces on a verified representative environment.

The zero targets for redundant requests, routine document reloads, background blanking and refresh-induced draft loss are directly testable. Under 50 ms input-to-paint and under 100 ms click-to-usable cached navigation are plausible for bounded views. Use under 300 ms p95 for common bounded authenticated reads and under 1 second click-to-usable for uncached common pages on a defined dataset/network. Establish a separate budget for All Time analytics after the baseline. Report cold auth, cold asset load, warm remount and in-memory cached navigation independently.

## T. Five highest-impact improvements

1. Remove transaction history from New Order and Record Sale.
2. Make snapshot history read-only and coalesce ordered capture.
3. Share session-scoped reads with targeted mutation invalidation.
4. Keep data, controls and drafts mounted during refresh.
5. Page Orders and Sales using compact lists and on-demand detail, then apply the same approach to Accounting.

## U. Measurements unavailable

No listeners on documented local Admin/API ports 3002/3003/5173/5174 or the configured loopback PostgreSQL ports appeared in the listener check. The repository documents a TEST database identity mismatch. The application startup path writes a snapshot after verifying the connection, so the audit did not start it or reset any data. Production was never exercised. [TEST environment](../TEST_ENVIRONMENT.md) · [Startup](../src/server/server.ts#L158)

Authenticated cold/warm and repeat navigation, real-data API request totals/bytes/p95, JS execution time, React commits, input latency, SQL counts/durations, EXPLAIN and Railway cache/compression metrics remain unavailable. Development behavior was inspected in source. Production client sizes were built and measured. Browser verification was limited to the repository's synthetic fixture. For a follow-up baseline, use an already initialized isolated database with verified identity and per-request timing, then non-executing EXPLAIN for candidate statements. Avoid snapshot-writing routes in live read-only measurement.

## V. First implementation phase

Start with Command Center New Order, Record Sale and Funds. Separate quick forms from historical loaders, pass fixed Show context where applicable, and keep modal drafts independent of refresh. Give Funds summary and open activity one refresh owner. Use existing writes and keep server confirmation. Verify request counts on repeated open, save success followed by refresh failure, fixed Show/date, and preserved input. Acceptance criteria are zero transaction-history GETs before quick forms, one read per needed shared resource, and no whole-view loading transition after a successful write. Establish authenticated baselines and snapshot-parity coverage before backend changes.
