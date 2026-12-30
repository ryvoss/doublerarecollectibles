# Business Intelligence Export V1

In admin **Reports**, choose **Export Business Data** once. Wait for the dated JSON download. The current tab and filters stay in place. The export always uses the standard periods, independently of report filters. Store the download as sensitive financial information. The owner decides whether to upload it for analysis. The application does no AI processing or external sharing.

## Contract and sources

GET /api/reports/business-intelligence accepts an authenticated admin session and no parameters or request body. The response is a private, no-store JSON attachment. Schema 1.0.0 uses stable IDs for joins. Check metadata.omissions and dataQuality before comparing exports.

- metadata gives the transaction clock, generation time, Chicago reporting day, date coverage, counts and limits. Source revision is null because a reliable build identifier is unavailable.
- businessContext contains owner assumptions. Edit the businessContext constant in businessIntelligence.ts when plans change. The weekly show cadence, $2,000 typical sales, $2,500–3,000 target, 24% historical margin and 3–4 day lead time are planning inputs.
- businessOverview pairs lifetime Accounting results with the current recorded position. financialPerformance uses shared Accounting facts and accountingFromFacts. Sale dates include standalone sales. FIFO cost follows allocations. Finalized pack actuals use visit dates and count once across split payments. Missing actuals leave costs unmatched. Estimates remain separate. Net operating profit deducts nonvoid operating expenses once and excludes Singles results.
- inventory and products use remaining landed basis after FIFO and conversions, split into physical and inbound stock. Owned includes both, even for inactive products. Remaining pack basis enters business position separately. Saved expected prices project revenue and gross profit only on priced quantities. Zero is a price. Profit divided by sold cost measures cost efficiency, not annualized return.
- shows groups surviving lines by product and finalized visit, then recurring event. Whole-event averages include empty finalized visits. Visit results overlap calendar sales. Do not add the two. Neither stockouts nor product opportunities can be inferred from missing lines. Show-specific expenses and net profit lack reliable attribution.
- purchasing separates drafts from committed orders. Receipt events measure elapsed calendar days from the order where recorded. They cannot establish the physical age of each remaining unit. Purchases use amended history. Receiving changes availability without another payment.
- funds groups signed ledger postings. Credit, capital contributions and purchase payments are separate from earnings. Posted balances cannot establish unrestricted purchasing cash. singles uses the Business Position valuation selection and ledger locations. Valuation changes cannot establish realized card profit.
- recommendations projects the existing 30-day Reinvestment Insights calculation, including recent and prior demand windows, scores, reasons and case guidance. Calendar velocity includes all channels. It cannot establish eligible-show demand.
- historicalTrends contains Monday weeks, calendar months and existing dated position observations. Gaps stay empty. No current stock is substituted for past inventory.
- metricDefinitions explains denominators and scope. Stored USD amounts generally use decimal strings, landed unit costs retain six places and native analytical outputs use numbers. Ratios are fractions. Null means unavailable. Inspect dataQuality for recorded observations, derived calculations, estimated projections, partial coverage, insufficient_data, not_tracked and unreconciled balances. Check affected IDs before relying on incomplete figures.

## Time and operational boundaries

The Chicago business date ends each inclusive 30, 60 and 90 day window, calendar YTD and lifetime. Dates stored as business days use Accounting's UTC date keys. Detail begins the day after the prior anniversary. Edge weeks and months are clipped. Earliest observed activity cannot certify complete history. Older open inventory can still appear in current detail.

BusinessDataExport.tsx uses the admin fetch path on demand. The protected reports router applies existing access and rate controls. businessIntelligenceHandler.ts validates requests, prevents concurrent generation per process and returns generic errors without logging financial payloads. No server file is retained. Product and event names are visible. Private notes, supplier contacts, credentials and raw ledger records are excluded.

businessIntelligenceData.ts loads shared facts in a repeatable-read PostgreSQL transaction with SET TRANSACTION READ ONLY and a database clock. It selects saved snapshots directly. The normal history capture service can write and must never be called here. biPeriods.ts, biInventory.ts and biShows.ts aggregate in memory. businessIntelligence.ts projects BusinessIntelligenceV1 and validates serialization separately from HTTP.

Detail collections are capped at 2,000 with omission counts. Oversized guarded inputs (over 50,000 rows per checked collection or sale lines) or JSON above 16 MiB fail with HTTP 413. The transaction timeout is 30 seconds. Full history and nested relations still consume memory before serialization. A synthetic 1,000-sale run took 74 ms for 175,424 bytes and 12 bulk delegate reads. This excludes real SQL latency and relation query expansion.

## Maintenance

Run npm test, the TypeScript project build, npm run build, targeted ESLint and scripts/verify-performance-quick-wins.mjs using synthetic fixtures. Check Accounting parity, inventory basis, missing and zero values, corrected visits, date edges, privacy, read-only calls and duplicate downloads. Benchmark representative anonymized data before increasing limits.

Extend the explicit projection and version literal together. Update definitions, privacy tests, representative fixtures and this document. Bump the major version for incompatible semantics or fields. Keep future integrations separately authorized and independent of the download handler.
