# Admin performance Phase 1

## Before implementation

Source-derived counts for the production-style UI, excluding auth, CSRF and writes unless shown. The November 29 [audit](admin-performance-audit.md) supplies the initial trace and fixture results.

| Workflow | Before |
|---|---|
| Command Center | Health + inventory, then Funds summary + active visit (4 reads in two waves). The dashboard disappears behind the initial loading/error branch. |
| Quick New Order | Orders + Products (2 parallel reads). Modal absent until both resolve. Saving the header repeats both and unmounts the editor during refresh. |
| Quick Record Sale | Sales + Products + Inventory + Shows (4 parallel reads). Modal gated on all four. Confirmed sale emits an event and closes. Full Sales refresh repeats four reads and hides content. |
| Funds contribution / adjustment | One write, then two summary reads through callback and event. Open activity can read entries twice. Activity toggle itself also re-reads summary. Shell inventory reacts. |
| Inventory refresh | Inventory + pack inventory, plus batch detail when selected. Broad events can add another inventory read from the shell. Loading hides tables and clears selected detail temporarily. |
| Product edit | PATCH then full catalog GET. The Products loading branch replaces the management UI. |
| Expense creation | POST then ledger + unrelated shell inventory. Ledger data disappears until the refresh resolves. |
| Order save | POST/PATCH or line write, then Orders + Products. The loading branch can unmount detail and draft UI. |
| Sale save | POST then four Sales reads on the full page plus global shell inventory. The loading branch hides existing rows. |

## A-B. Executive summary and bottlenecks addressed

Phase 1 removed historical reads from Command Center quick actions, consolidated Funds refresh ownership, scoped Dashboard inventory reads to the dashboard, and separated initial loading from revalidation. The implemented changes target request count and UI continuity. The synthetic fixture verifies request behavior, modal state, stock limits and successful writes followed by failed GETs.

## C. Quick New Order

The existing draft-header form opens immediately with local date and cost inputs. A successful create response supplies the confirmed draft header, and catalog options load for the next step. Subsequent detail changes refresh the affected order ID. Full Orders still loads Orders and Products independently on entry. The detail workflow still owns supplier assignment, purchase product conversion, quantities, allocation preview and finalization.

## D. Quick Record Sale

Compact Sales skips GET /api/sales, reuses the Command Center inventory summary, and requests Product options alongside GET /api/shows/sale-options. The new protected projection returns open visit IDs, dates, labels and status. A general sale remains unlinked unless a visit is chosen. The operational Active Show quick-sale modal continues to use its known visit and date and submits to the existing Sales endpoint. The full Sales page retains history and profitability reads. Sales revalidation after save refreshes history, stock and profitability while keeping existing rows visible.

## E-F. Funds and shell inventory

Funds uses one event-driven refresh after a committed contribution or adjustment. The mounted panel reads the summary once and reads activity once only while activity is open. Opening activity reads entries alone. Existing balances and available activity rows remain visible while refreshing. Errors offer read-only retry.

The Dashboard owns its inventory read only while visible. The startup health GET was removed from the UI; the API indicator reflects Dashboard inventory reachability. Dashboard panels and quick actions mount independently. Expenses and manual Funds entries emit scoped notifications, so their changes skip inventory and active Show reads. Older unscoped notifications still invalidate conservatively. Stock-affecting Sales and Order workflows continue to notify inventory consumers.

## G. Additional duplication and waterfalls

- Orders shares one supplier-credit read between its summary and finalize funding editor. A quick draft reads credits when a supplier is assigned.
- Start Show opens first and starts Shows, pack availability and Funds reads in parallel. It still reads fresh Funds for the starting snapshot.
- Product edit and product status use the confirmed server row. Case saves can change the matching Box and retain a catalog refresh. Inline Order product creation similarly applies the confirmed product and refreshes the catalog when a matching Box may have changed.
- Active Show's post-sale and pack-operation event owns its visit/performance refresh. The modal still refreshes its own inventory or pack data where needed.

## H-K. Loading, forms, cancellation and input

Orders, Sales, Funds, Products, Inventory and Accounting retain existing content during same-scope refreshes. Background indicators are local. Read errors keep available data visible and provide retry. Accounting switches to a placeholder until the selected scope is loaded and reports a confirmed expense separately from a ledger-refresh failure. Native dialogs and existing form components retain local state during unrelated reads. Confirmed submissions still close or advance intentionally.

Independent request controllers guard shell inventory, Orders, Funds, credit and Active Show reads. Updated reads abort on replacement or unmount. The browser fixture resolved an obsolete Funds response after its replacement and confirmed the newer balance remained visible. It also confirmed pending Admin reads abort on auth loss. The protected GET transport ignores a response after its explicit signal is aborted.

Quick actions leave historical components out of the immediate entry path. Sale form product filtering and available quantity lookups reuse stable derived data during quantity or price edits. No ordinary typing reads were introduced. The browser fixture confirmed a five-unit stock limit and an unchanged sale-line payload for a selected product. Large Show workspace and What-If render costs remain profiling candidates.

## L. Business Health characterization

Deterministic fixtures cover current Funds, supplier credit, Singles valuation, on-hand and inbound costs, PackPool cost transfer, committed correction/amendment effects on valuation inputs, daily create/update arguments at the existing local-midnight boundary, and latest snapshot per UTC week/month. Test seams allow fixture-backed persistence and direct testing of the existing history projection. Startup, hourly scheduling, mutation triggers, read-side capture and Repeatable Read isolation keep their current behavior.

## M. Before and after request counts

Counts exclude mutation requests, auth and first-write CSRF unless specified. Source-derived counts describe production-style mounts. The fixture verifies the marked paths using synthetic responses.

| Workflow | Before | After | Removed |
|---|---|---|---|
| Command Center initial | 4 reads in two waves | 3 independent reads for inventory, Funds and active visit | Health GET and child gate |
| Open Quick New Order | Orders plus Products | 0 before draft creation | 2 at open, browser verified |
| Save and continue Quick Order | Orders plus Products | Products only for line editing | 1 full history read, browser verified |
| Open Quick Record Sale | Sales, Products, Inventory, Shows | Products and open-visit options with dashboard stock | 2, browser verified; smaller Show projection |
| Save Quick Sale | Competing page refresh and dashboard notification paths | Confirmed POST, then one dashboard inventory GET alongside affected ambient data | History refresh dependency; POST and inventory count browser verified |
| Funds contribution / adjustment | 2 summary, up to 2 entries when open, and shell inventory | 1 summary and 1 entries only when open | 1 summary, potential duplicate entries, shell inventory; browser verified |
| Expense creation | Ledger and shell inventory | Ledger on Accounting | 1 shell inventory read, browser verified |
| Edit ordinary product metadata | Catalog GET after PATCH | Confirmed row update | 1 catalog read, source-derived |
| Inventory reorder point | Inventory, packs and selected detail via broad event, with possible shell inventory | Confirmed row update and recommendations invalidation | 2-4 unrelated GETs depending on expansion/mount, source-derived |
| Save existing Order detail | Orders plus Products | Selected order detail | 1 read and narrower order scope, source-derived |
| Save on full Sales page | Sales, Products, Inventory, Shows and profitability plus shell inventory | Sales, Inventory and profitability | 3 GETs, source-derived |

## N. Timing and payload measurements

No verified isolated PostgreSQL listener or authenticated local Admin was available. Real modal-open, save-to-ready, input-to-paint, API and payload comparisons remain unmeasured. The synthetic fixture verifies counts and behavior. The production build completed, which establishes build validity independently of interaction performance.

## O-P. Financial, security and test validation

- TypeScript root and application checks passed. Full production client/server build and git diff --check passed.
- The configured test suite passed 245 tests. The PostgreSQL purchasing/concurrency test was skipped because an isolated database could not be verified. No live database reset or production-data test ran.
- The extended browser performance fixture and existing Show sale correction UI fixture passed using synthetic data. They cover quick-action request counts, confirmed Quick Sale stock and line payload, Funds contribution/adjustment and open-activity scope, retained draft input, stale read handling, Accounting refresh failure, duplicate submissions and auth loss. The Show correction fixture separately covers finalized locks and correction payloads.
- Financial fixtures cover landed costs, stored FIFO/COGS, Funds and Accounting semantics. Existing authoritative writes, receiving logic, reconciliation and immutable audit records are preserved. The new Shows option read inherits the existing Admin and no-store boundary. Authentication, Origin and CSRF tests passed. Retained client data is in memory.
- npm audit --omit=dev reported 8 advisories, 6 high and 2 moderate, in the existing dependency tree. Its advisory exit was nonzero. Dependencies were outside this phase and were left as installed.

## Q. Files changed

- Admin shell and reading helpers in src/App.tsx, src/client/businessRefresh.ts and src/client/adminFetch.ts.
- Operational pages and panels in OrdersPage, SalesPage, AccountingPage, InventoryPage, FundsPanel, ActiveShowPanel and OrderPurchasing. BusinessHealthPage and ReinvestmentInsights consume scoped notifications.
- Protected open-visit projection in src/server/routes/shows.ts. Business position fixture seams and history projection in src/server/services/businessPosition.ts and src/server/routes/reports.ts.
- Coverage in src/server/services/businessPosition.test.ts and scripts/verify-performance-quick-wins.mjs.

## R-T. Limitations, deployment and next phase

Measurements and financial concurrency tests with real PostgreSQL remain outstanding. Synthetic Chrome checks prove selected paths rather than every operational workflow combination. Legacy broad events remain for workflows outside the targeted changes. Some reference reads, including Start Show and its fresh balance, may still overlap with adjacent consumers. Full Orders/Sales history, pagination, all-time accounting, shared cache and snapshot execution remain later work.

The client and API need to be released together because Quick Sale uses the new protected Shows projection. Restart the local API after updating backend source. This phase has no schema or migration changes and was not deployed.

Before Phase 2, establish the representative-data latency baseline, agree on authenticated-session cache disposal and inventory/Funds/catalog query keys, and carry over request-count and mutation-safety assertions. Phase 2 has not started.
