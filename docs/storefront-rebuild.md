# Double Rare Collectibles — Storefront rebuild

## Phase 5.3 | Shows MVP polish

Show links now announce the full weekday, date and year for each endpoint, including ranges across New Year. The compact visible date block stays the same. Opening a show saves its occurrence slug with the list position on that history entry. Browser Back can restore the originating link and scroll position even after leaving the restored list for Inventory. A fresh visit starts at the top.

The schedule review confirmed chronological ordering, one featured occurrence, start-month grouping, inclusive Chicago dates, omission of unavailable details and exclusion of past events. Shows and Inventory share the same heading size, spacing, focus treatment and Back link conventions.

### Future Show Management boundary

The owner will maintain all public fields once in existing admin Show Management, the authoritative source. Each occurrence must be independently editable and publishable, including its dates, hours, venue, address, admission, website, table and public notes. Future publishing must explicitly select customer-safe fields and exclude internal notes, financial records and operational data. Publishing an occurrence must leave reservation and preorder pickup eligibility under separate owner control. Preserve the customer's selected occurrence where appropriate when browsing. General inventory availability cannot establish pickup eligibility.

### Review coverage

The fixture browser suite checks keyboard activation, accessible date ranges, row targets, direct URLs, refresh, missing and past shows, history through Inventory, external link destinations and overflow at mobile, tablet and desktop widths. Production continues to show an unpublished schedule and missing-event pages until publishing is integrated. Browser checks use emulation and inspect outbound URLs without contacting external sites.

## Phase 5.2 | Show detail pages

### Occurrences and navigation

Each [show row](../src/client/public/ShowsPage.tsx) is a single keyboard-accessible link to /shows/:slug. The stable ID identifies one scheduled occurrence. The slug is independent of the title, date and array order. The two Lakeside examples use /shows/lakeside-madison-01 and /shows/lakeside-madison-02. They share a title but have different dates, venues and hours. The accessible link name includes the date.

[PublicSite](../src/client/public/PublicSite.tsx) keeps Shows highlighted on detail and missing-event paths. The existing public history handler supports Back and Forward. Opening a row saves its list scroll position and focuses Back to Shows. Returning restores the originating link and position when the list entry is available, including after refreshing the detail page. A copied link opens independently and returns to /shows. Unknown slugs and nested invalid paths display Show Not Found with a return link. The existing HTML fallback still responds with HTTP 200.

### Event information and actions

[ShowDetailPage](../src/client/public/ShowDetailPage.tsx) reads the same typed preview data as the upcoming list. Its single column uses local Manrope, the dark theme, restrained gold links and dates, and subtle dividers. Each detail presents local calendar dates, supplied hours, venue, address, admission, table or booth and notes. Missing fields and empty sections are omitted. Date ranges include both endpoints. Current preview locations use America/Chicago. Printed local hours remain unchanged for remote visitors. A past occurrence stays reachable by slug and is labeled Past show. It is excluded from Upcoming Shows. Relative preview dates move with the Chicago calendar and do not represent actual commitments.

[Destination checks](../src/client/public/showDestinations.ts) build a standard Google Maps search only with a street, city and state. The address is encoded as one query. Website links require a reviewed absolute HTTPS origin without credentials. The reserved example.org origin is the only approved preview destination. Both external links open with noopener and noreferrer. Directions and websites are illustrative. No embedded maps or third-party requests run on page load. Browse Inventory uses the existing inventory route and explains that listings do not guarantee availability at the show.

### Established business requirements for future publishing and pickup

- Existing administrative Show Management will be the authoritative source of published customer-facing events. The owner must be able to schedule, edit, publish and unpublish individual upcoming shows without editing website code.
- Each scheduled occurrence will eventually be a pickup destination for reservations and preorders. Publication alone does not enable reservation or preorder pickup. General inventory availability and pickup eligibility at a particular event are separate business decisions.
- Future browsing should preserve a previously selected pickup occurrence where appropriate. This phase stores only list navigation context. No pickup selection or persistence, reservation, preorder, stock allocation or administrative integration was added.

### Validation

The isolated browser checks cover link names, keyboard activation, focus, active navigation, refresh, Back and Forward, scroll return, direct entry, recurring occurrences, date ranges, optional information, past and invalid paths, protected external links and browsing through to Inventory. Layout checks include 320, 375, 390, 768, 1024 and 1440px widths, minimum link heights and no horizontal overflow. Unit checks cover Chicago midnight, year rollover, inclusive endpoints, unapproved websites and map encoding.

The built application served over loopback at 320, 375, 768, 1024 and 1440px showed the unpublished list and Show Not Found for known preview, past and unknown slugs, even with ?mode=test. Compiled JavaScript excluded the preview names, slugs, IDs, venues, streets, ZIP codes, hours, admission, table information and notes. No business or external requests were observed. The browser suite used synthetic records, emulated Chrome viewports and no business database. External destinations were inspected without visiting them. Physical devices and live publication remain unverified.

## Phase 5.1 | Upcoming Shows | December 31, 2026

The existing **Shows** navigation item serves /shows. [ShowsPage](../src/client/public/ShowsPage.tsx) uses one compact Upcoming Shows heading, a restrained gold edge on the next occurrence, then month and year headings over a vertical list. The [page styles](../src/client/public/ShowsPage.css) use local Manrope, existing surface tokens and thin separators. Dates occupy the left column. The name, city and state, weekday or weekday range and supplied local hours sit beside them. Missing fields take no space. Semantic lists, heading levels and machine-readable time elements support reading in order. Phase 5.2 adds one link per occurrence.

### Calendar and preview rules

- [showSchedule.ts](../src/client/public/showSchedule.ts) compares inclusive YYYY-MM-DD calendar keys against today in America/Chicago. A single-day event remains visible through its date. A multi-day event stays visible through its last local day, even after its start. Printed dates and weekday names use the calendar key without shifting it to the browser timezone. Hours are informational and do not create intraday cutoffs.
- Sort by start, then name and stable occurrence ID. Promote the first eligible occurrence once. An earlier start still running is labeled In progress. Group the remaining rows by start month and year, including cross-month events only once. When no shows qualify, display "No upcoming shows have been published yet."
- [showFixtures.ts](../src/client/public/showFixtures.ts) supplies seven deliberately unsorted sample occurrences with stable IDs, relative dates, one completed multi-day event, two upcoming date ranges and an example without location or hours. The first date is tomorrow relative to the Chicago day on page render. Preview dates move with the clock and never represent real commitments. The existing Vite DEV guard allows the fixtures only in private development and isolated TEST mode. Use npm run dev:test and visit /shows. Production always uses an empty schedule.
- **Future pickup destinations:** An approved live show occurrence will eventually be selectable for reservation and preorder pickup. Its stable ID must identify one dated occurrence even if the show name repeats or the date changes. The preview IDs are local only. The page makes no eligibility decisions, selection, inventory allocation or changes to admin Show records. The reservation-first direction below continues to apply.

### Validation

Date tests cover Chicago winter and summer midnight, ongoing and past ranges, single days, year and month rollover, deterministic tie handling, missing optional information and empty schedules. Synthetic loopback Chrome checks cover direct loading, refresh, navigation, heading hierarchy, active navigation state, unique chronological rows, group membership, contained text and zero API requests at 320, 375, 390, 768, 1024, 1440 and 1920px. Inventory, product details and existing synthetic admin checks remain in the same regression run. The built application served on loopback at 320, 375, 768, 1024 and 1440px showed the empty state even with ?mode=test. Fixture names, occurrence IDs and hours were absent from the shipped JavaScript.

Tests used emulated browser widths and synthetic records. No physical device, live calendar, production server or database was used. The date is evaluated when the page renders. A tab left open overnight may need a refresh.

## Phase 4.6 | Inventory MVP polish | December 31, 2026

The browsing and detail pages remain information-only. The reservation-first direction below is unchanged. A future phase will support reserving existing stock, preordering incoming stock and selecting Show or local pickup. This pass adds no purchasing, reservation, pickup or Show functionality.

### Customer journey fixes

- On a 320px preview the selected language was clipped and the search hint ended mid-phrase. The phone toolbar now keeps language and stock together, followed by full-width sorting, matching keyboard order. The shorter hint retains all four searchable fields. Toolbar controls, category buttons and Clear Filters have a minimum 44px target at default size. The count row reserves the same height before and after Clear Filters appears.
- [Search](../src/client/public/inventoryBrowse.ts) normalizes accents and treats & and the word "and" alike in both the query and product text. The displayed title and the URL retain the original characters. For example, "Pokémon 151", "Scarlet and Violet 151" and "Scarlet & Violet 151" all find the Japanese 151 box. Multi-term matching, default availability grouping, numeric price sorting and alphabetical sorting retain their existing behavior.
- [PublicSite](../src/client/public/PublicSite.tsx) restores a card only for a saved list entry. A shopper entering a product by direct URL and pressing Back to Inventory now starts at the top of the list with focus on main. Tab moves to search. A return to a real prior grid retains its query, scroll position and originating link focus.
- A filtered count of zero still offers Clear Filters. Enter on that action resets the browsing filters, retains the explicit sort and focuses search. An unpublished inventory has no search or filter controls. Unknown detail URLs still provide the missing-product message and a route back.

### Validation

The [synthetic Chrome checks](../scripts/verify-performance-quick-wins.mjs) cover 320, 375, 390, 768, 1024, 1440 and 1920px inventory widths and 320, 375, 768, 1024 and 1440px detail widths. The checks exercise search variants, categories, combined language and stock selection, all sort orders, result counts, keyboard recovery, history traversal, refresh, scrolled return, direct links, broken or absent images and long names. The grid retained its two, three and four columns without page overflow. Shared USD and availability rendering, modified-link behavior and the private admin boundary remain in place.

The local production build was served on loopback with the list, a known fixture URL, an unknown slug and a nested invalid URL. The list showed only its unpublished state and the detail paths returned Product Not Found. No public API request was observed. The built JavaScript contained none of the twelve preview names, slugs or price fields. The admin regression fixture used synthetic responses and no database.

Validation passed for 166 unit/service checks, 38 auth/route checks, TypeScript, production build, scoped lint and git diff --check. The isolated PostgreSQL purchasing suite was skipped. Checks used emulated Chrome viewports and neutral packaging. Physical devices, live inventory and production infrastructure were not exercised.



## Phase 4.5 | Product details | December 31, 2026

### Reservation-first direction

Double Rare is a reservation-first storefront. Customers will be able to reserve existing inventory or preorder incoming inventory, choose quantities, select an upcoming show from the business calendar for pickup or arrange local pickup, and receive a reservation or preorder confirmation. Traditional online retail checkout, shipping and shopping carts are deferred until much later.

This phase stops at product information. The price and availability share a simple area immediately before optional specifications and description. Future approved actions can follow the availability line without an empty panel today. Current public labels remain In stock, Low stock and Sold out. Coming Soon, Preorder Available and Fully Reserved are future states that require approved inventory rules. No reservation, preorder, fulfillment, payment or Show logic runs here.

### Product links and return behavior

Each grid item is one native link to /inventory/:slug. Slugs are explicit and independent of names, prices, list order and search queries. Modified clicks retain browser behavior. The public shell keeps Inventory active, sets the product title, and moves keyboard focus to Back to Inventory during in-app navigation. The established history fallback handles direct and refreshed paths.

The list entry stores its vertical position in browser history. The product entry remembers only the originating Inventory URL, including its browsing query. Back to Inventory traverses that history entry and restores the card focus, scroll position and URL-driven selection. Browser Back and Forward use the existing popstate handler. A copied link or fresh tab has no originating entry and returns to /inventory. No private session or persistent business record is used.

[ProductPage](../src/client/public/ProductPage.tsx) looks up the same development and isolated TEST array as the grid. It shares image containment, USD price formatting and availability rendering with [ProductCard](../src/client/public/ProductCard.tsx). The neutral square frame precedes the text below 40rem of available space and sits to its left at wider widths. The name wraps without truncation. Only existing set values and provided specifications and descriptions are rendered. Missing or failed images show the same neutral fallback. Unknown paths under /inventory/ show Product Not Found with a return link.

The Vite development-only gate still excludes preview records in production. Even a known preview URL receives the missing-product view there. This is a client-side state within the existing HTML fallback, which responds with HTTP 200. No retired publication, storage or business endpoint was enabled.

### Regression checks

The loopback browser fixture exercises keyboard and image activation, active Inventory navigation, deep links, reload, Back and Forward, return to a scrolled and filtered grid, absent and failed images, optional sections, all three stock states, invalid paths and long titles at 320, 375, 768, 1024 and 1440px. Synthetic packaging and emulated screens are used throughout. No real product images, device hardware or production service is required.



## Inventory browsing preview | December 30, 2026

**Production remains unpublished.** The public /inventory page shows its heading and the message "Inventory listings are not available yet." It makes no business or session requests. Query parameters cannot enable the fixture catalog. The layout and browsing controls appear only under the existing Vite DEV check in development or isolated test mode. Use `npm run dev` or `npm run dev:test` on a private machine. No database, private images or API server is needed to preview the page.

### Layout

[InventoryPage](../src/client/public/InventoryPage.tsx) uses the full centered 72rem public container. Search comes first below the compact heading, followed by a horizontal category strip, language, In Stock Only and sorting, then the result count and grid. The selected category uses a gold underline and aria-pressed. On small screens the categories scroll within their own row. The stock checkbox sits below the two selects when space is tight. There is no sidebar or separate Apply step.

| Available content width | Columns | Verified viewport widths |
| --- | --- | --- |
| Under 38rem | 2 | 320, 375, 390px |
| 38rem to below 55rem | 3 | 768px |
| 55rem and up | 4 | 1024, 1440, 1920px |

[ProductCard](../src/client/public/ProductCard.tsx) keeps the square contain frame, neutral packaging stand-ins and missing-image fallback. The five subgrid tracks align the image, wrapping title, combined language and type, off-white USD price and stock text within each row. Green, muted amber and gray dots supplement the written statuses. The Phase 4.5 native card links above supersede the original static presentation.

### Browsing and history

[Preview fixtures](../src/client/public/inventoryFixtures.ts) contain twelve examples across five types and four languages, including Simplified Chinese. Preview prices use integer cents. The grid count identifies preview data. Categories and languages come from the whole fixture list so users can change their selection even with zero results.

[Browsing rules](../src/client/public/inventoryBrowse.ts) read the URL on each change. For example, `/inventory?q=eevee&type=Booster+pack&language=Simplified+Chinese&stock=1&sort=price-asc` combines all five choices.

- `q` matches every whitespace-separated term, case-insensitively and in any order, across name, set, language and product type. Clear search leaves other selections intact.
- `type` and `language` select exact fixture values. All Products removes the type filter. `stock=1` keeps both in-stock and low-stock products.
- With no sort parameter, available products come first and each group retains catalog order. `price-asc`, `price-desc` and `name` use the explicit order across every match, including sold-out items. Unknown options fall back to defaults.
- Clear Filters removes search, category, language and stock together while preserving the chosen sort. When a combination yields zero matches the result area explains how to recover. The live count announces changes and the clearing actions return focus to search.
- The existing public history handler records individual control changes. A continuous search edit replaces its intermediate keystrokes after the first change. Back, Forward and refresh restore the query. No stored business settings change.

### Validation

The isolated Chrome fixture checks layout, horizontal scrolling, long names, missing images, status and price alignment, native keyboard interaction, multi-term search, sorting, combined filters, zero matches, clearing and history restoration. The production build served over loopback was checked at all six requested widths with preview-like URL parameters. Only the unpublished message appeared. The built JavaScript excluded the preview product names, fixture prices and availability strings. Existing admin browser regression checks still run against synthetic responses. Physical devices, real customer inventory and production infrastructure are outside this phase.



## Initial inventory grid (superseded by browsing preview) | December 30, 2026

This historical layout preceded the browsing preview above. The Inventory route keeps the public shell, 72rem content limit, fluid gutters and local Manrope. A compact heading and toolbar lead directly to the count and product list. The development preview pairs a search field and sort selector with a compact Filters button on smaller screens. Wider layouts put product type, language and availability selectors in a left sidebar. All controls are disabled and excluded from keyboard navigation. Cards are plain list items without actions or links.

| Available inventory width | Columns | Filter placement |
| --- | --- | --- |
| Below 38rem | 2 | Toolbar |
| 38rem to below 55rem | 3 | Toolbar |
| 55rem to below 66rem | 3 | 13rem sidebar |
| 66rem and above | 4 | 13rem sidebar |

[InventoryPage.css](../src/client/public/InventoryPage.css) uses container queries against the available public content area. [ProductCard.tsx](../src/client/public/ProductCard.tsx) uses a square charcoal image frame with object-fit: contain, followed by language, a semibold product heading, type, price and availability. The six grid tracks are shared across each row with CSS subgrid. Names wrap naturally while prices and status lines stay aligned. Gold and red dots accompany explicit stock text. Missing images keep their square space and display "Image unavailable".

### Preview and production boundary

Open /inventory with npm run dev or npm run dev:test on an isolated machine. The [typed preview fixtures](../src/client/public/inventoryFixtures.ts) contain ten illustrative listings, three neutral inline SVG proportions and two missing images. The count identifies the layout preview. No images come from business storage. The fixture function runs only under Vite DEV with mode development or test. Keep development servers private. No query string, role, admin setting or runtime switch enables the preview in a production build.

Production shows only the Inventory heading and "Inventory listings are not available yet." This state makes no claim about actual stock. No live products, customer requests, stock calculations, search, sorting, filtering, publishing changes are part of this phase. All retired APIs remain closed. Home and Shows retain their existing content.

### Layout verification

The isolated Chrome fixture checks two columns at 320, 375 and 390px, three at 768 and 1024px and four at 1440 and 1920px. The sidebar appears at the tested widths from 1024px onward. Checks include header alignment, disabled controls, square frames, image fit, readable multi-line names, matching price and availability rows, horizontal overflow, API isolation and the existing admin regressions. TEST-mode Vite was checked separately from the built production application. The production page served on loopback showed only the empty state at 375, 768 and 1440px. No fixture records or preview labels were found in the built JavaScript. These are simulated viewports with no business database or approved product photography.

## Navigation and page framework | December 30, 2026

The approved customer MVP has two goals: browse current inventory and find upcoming shows. This phase establishes the routes and page layout. Live inventory and show records remain deferred.

| Primary link | Path | Current main content |
| --- | --- | --- |
| Home | / | Empty |
| Inventory | /inventory | Interactive preview in development and TEST. Unpublished message in production. |
| Shows | /shows | Fixture schedule in development and TEST. Unpublished empty state in production. |

The original icon and two-line wordmark now form a single Home link. Native links preserve modified clicks and direct addresses. The current primary link has a gold underline and aria-current="page". From 40rem up, the brand and navigation share a single row in the 72rem container. Below that breakpoint, a 44px Menu button expands the same navigation below the brand in document flow. Enter and Space toggle the button, Tab moves through links, and Escape closes the menu and restores button focus. Choosing a destination closes the menu and focuses the named main landmark.

RootApp keeps its existing admin gate, pathname normalization and popstate listener. Ordinary public clicks use pushState. PublicSite selects HomePage, InventoryPage or ShowsPage and sets the document title. The brand is separate from each page heading. A trailing slash or query string does not change the selected page. Other public browser paths still fall back to Home. The existing SPA fallback serves direct loads and refreshes. No customer API, authentication probe, inventory query or Show query is needed. The existing protected admin and media policies stay in force.

The loopback Chrome fixture checks 320, 375, 820 and 1440px layouts, real anchors, keyboard focus, expanded and current states, headings, direct loads and refreshes, history traversal, overflow, local fonts, network isolation and admin regressions. The fixture uses synthetic responses. Physical devices and production routing remain outside this check.

## Header foundation | December 30, 2026

Before navigation, the public root and legacy customer paths shared one normal-flow banner with an empty main landmark. The banner replaces the centered placeholder. Its only content was the [existing square brand icon](../public/favicon.svg) and a single native heading, **DOUBLE RARE COLLECTIBLES**. The unchanged gold D SVG scales proportionally from 36 to 44 pixels. Its empty alt avoids repeating the adjacent business name. This initial version preceded the navigation above.

The header uses the dark surface and hairline tokens. The brand row shares the 72rem width limit and fluid gutters with the public foundation. A 12px gap separates the icon from two vertically centered lines of local Manrope at weight 600. The off-white first line scales from 16 to 18px. The gold second line uses 0.625em and 0.14em tracking. A public-only root font-size rule keeps rem sizing consistent when the admin stylesheet has already loaded. It stops applying when the public view unmounts.

The synthetic Chrome checks cover 320, 375, 820 and 1440px widths. The banner including its border measures 61px on phones and 69px on tablet and desktop at default zoom. Checks include SVG decoding and aspect ratio, text alignment, one accessible heading and banner, empty main, no overflow, fallback fonts, local-only requests and admin style isolation. No physical device or production verification.



## Public visual foundation | December 30, 2026

The original visual foundation used a centered business name. This dark theme supersedes the white Phase 0 treatment below. Keep the public view independent of admin CSS and queries. Scope public rules and tokens to .public-site in src/client/public/PublicSite.css. Keep the single React entry and existing admin and API boundaries.

### Palette and contrast

| Token | Value | Use |
| --- | --- | --- |
| --page | #101010 | Neutral page canvas |
| --surface | #181818 | Surface |
| --surface-raised | #212121 | Elevated surface |
| --border | #303030 | Subtle one-pixel dividers |
| --gold | #D4AF37 | Primary accent, business name and keyboard focus |
| --red | #C53038 | Restrained secondary accent |
| --text | #F2F2F2 | Primary text |
| --text-secondary | #A3A3A3 | Supporting text |

Gold against the page is 9.05:1. Across all three dark backgrounds, gold reaches at least 7.66:1 and supporting text at least 6.38:1. Red on those backgrounds ranges from 2.96:1 to 3.49:1. Avoid red for small text. Primary text on red reaches 4.87:1. Use page-colored text on gold. The border alone is too subtle to identify controls. Check every state for 4.5:1 normal text, 3:1 large text and 3:1 essential control and focus indicators. Provide cues beyond color. Use the two-pixel gold focus outline with a four-pixel offset against dark surroundings.

### Type and geometry

One unmodified Latin variable Manrope WOFF2 (24,836 bytes, @fontsource-variable/manrope 5.2.8) is bundled locally by Vite. The [SIL Open Font License 1.1](../public/Manrope-OFL.txt) ships alongside the build. Use font-display swap and system-ui, sans-serif fallback. No remote font requests, preloads or font packages. The CSS weight range is 400 through 600. Body text uses 1rem at 400, supporting text 0.875rem and headings 600 with a 1.25 line height. The original placeholder heading scaled from 1.375rem to 2rem with slight negative tracking.

Use a four-pixel spacing unit with steps 4, 8, 12, 16 and 24 at default text size. Start with fluid gutters, a 72rem content maximum, four-pixel corners and border-box sizing. The background fills the viewport and content may grow or wrap when enlarged.

### Permanent constraints

Keep a quiet, neutral retail presentation. Avoid gradients, tinted surfaces, glow, glass effects, decorative shadows, motion, background art, pills, oversized type, excess whitespace and dashboard patterns. Keep gold primary and red occasional. No speculative components, UI kits, decorative icons, slogans or calls to action. Review one approved change at a time on mobile and desktop. Retired routes and APIs stay closed until explicitly approved.

### Verification

The loopback Chrome fixture checked 320, 375, 820 and 1440 pixel widths, legacy paths, heading text, background, viewport coverage, overflow and network requests. Chrome reported the local custom face for the heading and a system font with the WOFF2 blocked. The fixture also checked admin Reports isolation and editorial preview colors. The build, TypeScript, scoped lint and 204 automated tests passed. The TEST-only database purchasing suite was skipped. Browser checks use synthetic responses and emulated viewport sizes.


## Controlled reset | December 30, 2026

**Implemented locally on `development/storefront-reset`.** The verified recovery branch `backup/storefront-before-reset` points at `859d139bb187fe2536dbfc7439c2cc52abebd765` on main. This audit was an untracked file before work began and is retained below. The backup captures the tracked storefront and contains no database or object-storage snapshot. Inspect it with `git show backup/storefront-before-reset:src/client/public/PublicSite.tsx`. Review any selective restoration separately, especially anonymous routes. No push or deployment.

### Delivered behavior

- The existing entry and RootApp still gate /admin and descendants. Every other browser-history page, including old inventory queries, news details and unknown paths, renders the same white, centered **Double Rare Collectibles** heading. Existing static files and API routes take precedence. The SPA fallback still returns 200 for missing customer pages. This temporary soft 404 keeps deep links usable during the rebuild.
- PublicSite.tsx and PublicSite.css are the entire public view. Removed customer layout, catalog context, browsing state, cards, details, contact options, customer news, marketing metadata, unused starter assets, customer-only tests and the old storefront review harness. The page performs no data loading.
- The admin editor now owns EditorialPreview.tsx and its styles. Announcement and article previews are inert. Storefront Manager retains the / link, disables Preview Inventory, and keeps editing, listing prices, bulk upload, Show settings, publishing flags, brand assets and content records. Existing destination strings, image URL helpers, price and availability rules and site configuration contracts remain in use by admin. ProductImage and ReportApi tests remain under the existing public test glob.

### Access policy in effect

| Route | Result |
| --- | --- |
| /api/public/site, /inventory, /editorial, /news, /news/:slug and /contact under the same prefix | Empty no-store 404 for all sessions before JSON parsing, session lookup or application reads. Contact handler, mail delivery and public data routers removed. |
| /api/public/product-images/... and /api/public/site-assets/... | Existing paths, image throttles and private storage. ADMIN required for GET and HEAD. Anonymous 401, non-admin 403, stale keys 404 after authentication. Successful media and new object metadata use private, no-store. |
| /api/health, /api/auth, /admin and protected business APIs | Existing authentication, session, Origin, CSRF, page redirects and private response controls continue. See [deployment security](../DEPLOYMENT.md). |

### Validation and limitations

- npm test passed 166 unit/service checks and 38 auth/route checks. The isolated PostgreSQL purchasing suite was skipped. Synthetic session tests exercise anonymous, signed-in and logged-out requests, a non-admin guard fixture, invalid media assignments, GET/HEAD, contact POST, no-store, login, logout and CSRF. Fake storage supplies bytes without live credentials.
- The headless browser script verify-performance-quick-wins.mjs used a loopback server and mocked API. Verified the single heading, white background, viewport height, no horizontal overflow and no fetches at 320, 375, 820 and 1440 pixels across home, inventory, news and unknown URLs. Verified Manager preview links, listing and bulk-upload launch controls, both editorial previews, category save, session replacement, admin navigation and existing operational and report checks.
- TypeScript, production build, changed-file ESLint and git diff --check passed. No database setup, schema edits, migrations, production writes, email, deployment or infrastructure changes.
- Test fixtures do not establish production proxy behavior, real uploads, physical tablet behavior or end-to-end database-backed workflows. The two upload verification scripts require a disposable local TEST API on port 3003 and TEST_ADMIN_COOKIE for an active TEST session. These scripts change fixture records and were left unexecuted. Never log or commit the cookie. Previously cached immutable images can survive until expiry. Existing stored content remains available to admins during the pause.

The following Phase 0 notes are historical. The implemented access policy and preview decisions above supersede their proposed alternatives. The standing rules remain in force. Business Intelligence Export and Show-Based Inventory Optimization remain paused.


Phase 0 · December 30, 2026 · Read-only repository audit · Baseline `859d139`

## Decision and scope

**Retire the customer interface and close its public API surface together.** The admin Storefront editor imports customer components, and its image previews use anonymous image endpoints. Deleting the public directory or blocking its entire API prefix in isolation would break admin workflows.

The first implementation, after approval, should render a single heading reading **Double Rare Collectibles** at `/`, using a small independent public component and scoped stylesheet. No navigation, catalog, search, filters, listings, editorial, inquiries, tracking, settings lookup or admin session probe on that page. Keep the single service, HTML entry, admin access and all business records. Business Intelligence and Show-Based Inventory Optimization remain paused.

### Standing development rules

- Approve, build, review and refine one feature before starting another. Treat restored legacy behavior as a new scope decision.
- Check mobile and desktop from the first version. Keep the public root independent of admin styles, state and data loading.
- Use direct implementations. Introduce a dependency, design system, abstraction or additional endpoint only for a demonstrated approved need.
- Keep admin workflows, server authorization, private storage and business definitions intact. Publishing settings can remain editable while publication is off.

## Pre-reset architecture

`index.html` → `src/main.tsx` → `src/RootApp.tsx` mounts one React tree. RootApp normalizes trailing slashes, tracks history and query strings, and eagerly imports PublicSite and AdminLoginPage. Only exact `/admin` and its slash descendants enter the client session gate. Authenticated users load `src/App.tsx` lazily. Session loss, tab revalidation, cache identity and login redirects live in this same root. A component boundary is sufficient for the reset. A second Vite build or service adds no benefit here.

| Current browser path | Implementation under src/client/public/ |
| --- | --- |
| / | PublicSite shell, responsive navigation, announcement, configurable sections, featured inventory, activity, categories, upcoming Shows, calls to action and footer |
| /inventory | PublicInventoryPage, query-driven search, filters, sorting, cards, price/status display, detail modal and inquiry options |
| /shows, /buy-sell-trade, /contact | PublicSite sections, Show cards and ContactOptions dialog/form |
| /news, /news/:slug | Lazy NewsPage, pagination and article detail |
| Other non-admin paths | PublicSite's client-side missing-page view |

PublicLink and RootApp handle same-origin history. PublicCatalogProvider owns shared inventory fetching and freshness. PublicSite loads settings and editorial data and changes title/favicon. NewsPage loads news separately. The server's production GET/HEAD history fallback can return HTTP 200 even when React renders a missing page.

## Disposition for the approved reset

Paths below are repository-relative. **Remove** describes future customer behavior. **Preserve** protects operational dependencies. **Review** requires separating consumers before removal. No code or data removal is part of this audit.

| Decision | Files | Treatment |
| --- | --- | --- |
| Remove | `src/client/public/{PublicSite,PublicCatalog,PublicInventoryPage,PublicInventoryCard,PublicProductStatus,PriceDisplay,ProductDetailModal,InventoryEmptyState,FeaturedInventorySection,ComingSoonSection,NewsPage,ContactOptions}.tsx` | Retire routes, provider, state, effects, search, pricing UI, inquiry portal, news and customer layout. Replace the root with the heading only. |
| Remove | Same directory's PublicSite.css, PublicInventoryPage.css, ProductDetailModal.css and ContactOptions.css | Retire customer layout, responsive rules and dialogs after checking preview rendering. |
| Remove | Customer-only assertions in Storefront, ContactOptions and ProductDetailModal tests, customer portions of StorefrontSections tests and `scripts/review-storefront.mjs` | Replace with reset acceptance coverage. Keep applicable shared checks. |
| Preserve | `src/App.tsx`, admin styles, AdminLoginPage, adminFetch, queries, PublicSiteManagerPage and its CSS, StorefrontContentManager, PublicListingManager, ProductModal, ProductImage, ProductImageManager, BulkProductImageUpload | Retain navigation, configuration, editorial CRUD, Show visibility, categories, product listings, price controls, uploads and previews. |
| Preserve | `src/server/routes/{products,inventory,site}.ts`, services/siteConfiguration.ts, productImageStorage.ts, productImageReplacement.ts, shared/bulkProductImages.ts, Prisma schema and migrations | Keep protected reads/writes, price validation, image replacement, private objects, keys, visibility flags, historical content and product hierarchy. No clearing, repricing, migration or data rewrite. |
| Preserve | `src/server/server.ts`, auth/, security/, services/frontendStatic.ts, Vite config, Railway configuration, environment, session and database infrastructure | Retain startup, security, storage, admin protection and static delivery. Narrow route wiring changes only as required below. |
| Review | `src/RootApp.tsx`, `src/main.tsx`, `src/index.css`, `index.html`, `public/favicon.svg`, `public/icons.svg`, `src/assets/` | Retain boot, viewport, admin loading/login styles and shared ProductImage.css. Scope global rules so admin defaults survive. Review old marketing description, theme and icon references. Static files ship independently of React imports. No blanket asset cleanup. |
| Review | StorefrontSections.tsx, PublicLink.tsx, PublicTheme.css, StorefrontRetail.css | StorefrontContentManager imports AnnouncementCard, NewsArticle and both stylesheets directly. StorefrontSections imports PublicLink. Retain the needed preview markup, dependencies and scoped styles on the admin side before retiring customer-only exports. Check global variables and cascade order after removing eager imports. |
| Review | `src/shared/{publicInventory,publicSite,storefrontContent,publicContact}.ts`, services/publicContracts.ts, services/storefrontContent.ts, routes/storefrontContent.ts | Keep admin types, validators, destination mappings, repository operations and protected content router. Separate public projections and publication filters from editing. Inventory also imports public money validation. |
| Review | routes/public.ts, routes/contact.ts, routes/mountApiRoutes.ts, services/contactEmail.ts and server.ts composition | Disable anonymous handlers at the server. Contact is mounted separately. Keep security controls and configuration. Retaining dormant modules is safer than removing shared wiring prematurely. |

The manager's **Preview Storefront** and **Preview Inventory** links currently open / and /inventory. The old live customer experience cannot survive the reset. Agree on the preview destinations before implementation. Keep inline previews and all editing controls working. Do not introduce a hidden replica or a new preview application.

## Public exposure and proposed access policy

Source of truth: `src/server/routes/mountApiRoutes.ts`, `public.ts`, `storefrontContent.ts` and `contact.ts`. All paths in this table are relative to **/api/public**. Removing browser links alone leaves these reachable directly.

| Method and path | Current consumer and exposure | Proposed reset |
| --- | --- | --- |
| GET /site | PublicSite loads branding, settings, contact information, assets and public Show information | Disable. Keep protected /api/site. |
| GET /inventory | PublicCatalog loads visible, active, sellable products, availability, images and prices including configured fallback | Disable. Keep protected inventory and listing APIs. |
| GET /editorial | PublicSite loads announcements, categories and activity | Disable only the public editorial router. |
| GET /news and /news/:slug | NewsPage lists published summaries and retrieves articles | Disable both, including pagination and direct slugs. |
| POST /contact | ContactOptions can trigger Resend delivery independently of the UI | Disable the separate contact mount before email handling. Verify no delivery even with valid input and Origin. |
| GET /product-images/:productId/:fileName | Cards, details and admin product/listing previews | Require existing ADMIN session for reads. Current lookup checks ID and assigned key without checking public visibility, active or sellable flags. |
| GET /site-assets/:assetSlug/:fileName | Logo, favicon, hero and admin asset previews | Require ADMIN session. Preserve type/key checks for primary-logo, favicon and hero-image. |

**Recommended boundary.** Keep the two existing image URL shapes so same-origin admin image tags can send session cookies. Apply no-store and the existing API guard before storage access, retain rate limits, remove the handlers' public immutable response override and keep wrong-key 404s. Do not expose the storage bucket or create a blanket authenticated pass-through to legacy feeds. Return a minimal no-store 404 for retired storefront endpoints, including signed-in requests, before database reads or mail dispatch. Cover HEAD and trailing slashes. Preserve unrelated unknown API behavior. Previously cached year-long public images and downloaded copies may remain accessible until eviction. An origin restriction cannot recall them.

Keep /api/health and /api/auth/{login,session,csrf,logout} working with their current method and access rules. All business APIs, including /api/products/public-listings, /api/products/:productId/image, /api/site/{settings,shows,assets,content} subroutes and /api/reports, stay behind no-store, ADMIN, authenticated throttling, Origin and CSRF protections as applicable. The word “public” in a listing name does not grant anonymous access.

## Deployment and recovery

[Deployment](../DEPLOYMENT.md) describes one Railway Express service with PostgreSQL, private image storage and Vite dist. Express applies Helmet, session and Passport middleware before route dispatch. Production protects /admin before static files and history fallback. Preserve /admin/login access, the secure host-only session cookie, trusted proxy, exact Origin enforcement, CSP, body limits and API JSON errors. Vite proxies /api in development and TEST. Its client gate alone cannot verify production page redirects. Keep existing build, bootstrap, health check and storage configuration. Review the deployment guide's public endpoint and caching descriptions when behavior changes.

The audit began with a clean working tree at `859d139`. Before implementation, verify the full commit ID and working tree again. Ensure any owner-approved changes intended for recovery are captured separately. Create a local backup branch such as `backup/storefront-before-reset` at the verified pre-reset commit and verify it resolves to that commit. Work on a separate branch. Git preserves tracked code only. Keep database records and bucket objects in place. Recover selected code through Git review so subsequent admin fixes survive. Reopening old endpoints requires an explicit security decision.

## Original implementation order

1. Obtain reset approval, record the checkpoint, settle preview links and old URL behavior, then capture synthetic admin and anonymous baselines.
2. Separate admin preview dependencies and shared tests. Verify editor rendering, image URLs and admin styles before deleting customer imports.
3. Restrict media and disable feeds and contact together with the new public root in one reviewed change. Preserve the API boundary before SPA fallback.
4. Render one semantic heading with minimal scoped CSS. Recommend the same placeholder for legacy and unknown public browser paths under the existing fallback. This preserves existing HTTP routing and yields a soft 404. A true 404 would require a separate routing decision. Remove unused customer modules, styling, metadata and fixture references after checking imports.
5. Run the gates below, review the diff and stop for owner review. No next MVP feature is implied.

## Required regression gates

Use synthetic data and [isolated TEST guidance](../TEST_ENVIRONMENT.md). Avoid live email, production records and destructive setup scripts.

- **Public browser** — test fresh loads, refresh, history, old inventory query links, news slugs, unknown paths and /administrator. Verify one readable heading on phone, tablet and desktop, no overflow or hidden interactive elements, and zero storefront, auth or business fetches from public UI. Inspect built CSS and requests for obsolete assets.
- **HTTP** — exercise real route composition with anonymous, expired, non-admin and ADMIN sessions. Test each retired method and HEAD, direct image access including unpublished products, bad keys, no-store, zero repository/mail calls for blocked requests and JSON API errors. Preserve health, CSP, login redirects, session renewal checks, logout, CSRF and cross-origin rejection.
- **Admin** — test /admin/login, /admin and deep refresh, account switching, navigation, Reports, inventory pricing, product editing and Show workflows. Verify listing GET/PATCH, individual and bulk images, asset upload/replacement/removal, inline editorial previews, settings, category assignments and Show visibility with synthetic fixtures. Check the agreed preview-link behavior.
- **Test discovery** — retain ReportApi.test.tsx under src/client/public or relocate it and update package.json's test:unit glob. ProductImage.test.tsx reads customer and admin files by path. Keep admin assertions. Preserve shared publicInventory, publicSite, storefrontContent, publicContracts, site, image storage/replacement and protected editorial tests. Update auth.integration.test.ts fixtures that currently expect public 200s. Add actual mount-level denial tests alongside contact.integration.test.ts and storefrontContent.test.ts.
- **Scripts** — remove old catalog assumptions from verify-performance-quick-wins.mjs while retaining admin request counts and editorial saves. Adapt verify-public-site-manager.mjs and verify-product-image-upload.mjs to check protected responses and anonymous denial. Keep verify-storefront-migration.mjs as historical migration evidence. Review fixture safety before running scripts that save settings or upload images.
- **Build** — run npm test, TypeScript project checks, npm run build, scoped lint and git diff --check. Inspect built static headers and confirm no schema, dependency, deployment or data changes.

## Original review basis and open decisions

Reviewed repository instructions, entry points, imports, route mounts, storage URL generation, security middleware, tests, scripts, [redesign handoff](storefront-redesign.md), [refinement review](storefront-refinement.md), [admin query guide](admin-query-guide.md), deployment and TEST documentation. Historical storefront reviews describe the previous design. Source and route composition govern this reset.

The main blockers to a directory-wide deletion are admin preview imports, cached media and mixed test discovery. The owner decision is how external preview links should behave while publication is paused. Recommended default: keep the homepage link pointing at the placeholder and identify the inventory preview as temporarily unavailable. Production cache contents, external consumers and live infrastructure were outside this source audit. No runtime checks or deployment were performed.
