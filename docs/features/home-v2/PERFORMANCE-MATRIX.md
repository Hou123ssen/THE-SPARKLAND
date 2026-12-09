# The Sparkland — Home V2 Performance Applicability Matrix

**Status:** HOME V2 PERFORMANCE APPLICABILITY — APPROVED
**Feature:** Home V2
**Baseline:** `ff9cf96b181a3603c7505d4eff63452b8732fc0c`
**Home V2 Design Spec:** Approved
**Home V2 Technical Spec:** Approved (Phase 4 authorization)
**Measurements:** None; this is a pre-implementation applicability review.

## Governance source and status

This review uses the reviewed V2.2 candidate sources available at `C:\tmp\the-sparkland-workflow-v2.2\docs\PERFORMANCE.md` and `C:\tmp\the-sparkland-workflow-v2.2\docs\SECURITY.md`. The Performance source SHA-256 is `BF22E5BE9E32452EF29938267CDEE6CD19AD6B41EB1BDFA4BD70772B387C9D28`. The Security source SHA-256 is `52DC6DE8EC2EF752C37CE8535C331F7FC060831C2C9F981FFC3C4C03C20ABEF5`. Their source provenance identifies the package as `V2.2 CANDIDATE (NOT ACTIVE)`. They are used here as the reviewed checklist and feature-review guidance, not represented as active policy in this isolated Home V2 worktree.

The six domains and 31 numbered standards below are reproduced from that source. Every standard has exactly one disposition. `DEFERRED` records identify the trigger/owner and why deferral is acceptable before the relevant deployment or evidence exists.

## Domain 01 — Frontend Performance Engineering

| Standard | Classification | Home V2 evidence | Required implementation action | Validation evidence |
|---|---|---|---|---|
| 01. Skeleton Loading | NOT APPLICABLE | Home is a read-only Inertia page with a bounded set of server-composed sections; it has no client-fetched catalogue state. The global document-entry loader is separate. | Render the static Home structure directly; do not add skeletons to imitate content that is already in the response. | Verify direct Home render and that an absent optional section leaves no placeholder gap. |
| 02. WebP / AVIF Image Optimization | APPLICABLE | Hero is the likely LCP image; editorial and product media are image-led. Existing public responsive-image and ProductMedia pipelines exist. | Serve appropriately sized responsive assets using existing media contracts; use WebP/AVIF where available with a valid fallback. Do not create a second product-media system. | Inspect actual `currentSrc`, `srcset`, MIME, dimensions, transfer bytes, and failed requests at 320/390/1440. |
| 03. Lazy Loading | APPLICABLE | Featured Frames, Featured Collection, Brand Story, and other media can be below the initial viewport. | Load the Hero eagerly; lazy-load below-fold images and use near-viewport behavior only when justified. Do not eager-load every section image. | Record request order and loading attributes; confirm below-fold media is not requested prematurely and appears when scrolled into view. |
| 04. Code Splitting | APPLICABLE | Inertia currently resolves page modules through the app’s dynamic page import map. Home is a route-level page. | Preserve the route-level page split. Do not add per-section chunks without bundle evidence. | Inspect production build chunks and confirm Home is not pulled into unrelated route entry chunks. |
| 05. Virtualization | NOT APPLICABLE | Home shows one primary and at most two supporting featured products, plus a small number of editorial sections. It is not an accumulating catalogue. | Do not add virtualization. Keep Home merchandising bounded by its approved selection contract. | Verify rendered featured product count remains at or below three and no unbounded list is introduced. |
| 06. Re-render Optimization | APPLICABLE | The page is mostly static server-provided content; animation could otherwise cause unnecessary updates. | Keep section props narrow and stable; avoid state for static content, per-frame React updates, and broad context subscriptions. | Use React Profiler or browser performance capture during representative scroll/motion; confirm no repeated React render loop. |
| 07. Optimistic UI | NOT APPLICABLE | Home is read-only and has no user mutation requiring optimistic state. | Do not add optimistic data mutation behavior. | Inspect interaction flows: navigation may proceed normally and no Home data is optimistically changed. |

## Domain 02 — Network & Data Fetching Engineering

| Standard | Classification | Home V2 evidence | Required implementation action | Validation evidence |
|---|---|---|---|---|
| 08. Request Deduplication | APPLICABLE | Current Home sends a broad `catalog` prop; the approved architecture replaces it with one focused `home` payload rather than client fan-out. | Compose Home data server-side in one page response. Do not fetch each section independently or issue duplicate catalog requests. | Playwright network log shows one Home document/Inertia response and no duplicate Home catalog endpoints. |
| 09. Debounce / Cancellation | NOT APPLICABLE | Home V2 has no approved search, filter, typeahead, or rapidly changing request input. | Do not add request debounce/cancellation machinery. If a future interactive feature adds remote input, review it separately. | Confirm Home interactions are links/buttons without repeated remote query input. |
| 10. Pagination | NOT APPLICABLE | Home presents a curated, fixed selection capped at three products; Shop and Collection routes own browsable catalog pagination. | Resolve only configured featured slugs; do not return all products. Keep catalogue browsing on canonical paginated routes. | Inspect Inertia payload size and ensure only selected products are serialized. |
| 11. Parallel Requests | NOT APPLICABLE | The `home` prop is assembled for one route response; there is no planned client-side fan-out to independent Home APIs. | Do not parallelize section requests. If server queries are independent, keep query count and database behavior evidence-led rather than adding browser requests. | Network trace shows no section-level request fan-out; inspect server query behavior for the Home request. |
| 12. Required Database Columns | APPLICABLE | Home needs a limited set of Product, Price, media, and Collection fields; broad record payloads are unnecessary. | Select/load only the columns and relationships needed for visibility, current price, canonical URLs, media metadata, and Collection identity. Preserve columns required for Eloquent relationships. | Query/log inspection confirms needed columns and relations; payload inspection confirms no model internals or unrelated fields. |
| 13. AI Streaming | NOT APPLICABLE | Home V2 has no AI-generated or streamed content. | Do not add streaming or AI dependencies. | Confirm no AI request/client or streamed response is introduced. |

## Domain 03 — Infrastructure & Caching Engineering

| Standard | Classification | Home V2 evidence | Required implementation action | Validation evidence |
|---|---|---|---|---|
| 14. CDN | DEFERRED | CDN behavior is deployment- and domain-dependent; this local Home V2 implementation does not establish production edge infrastructure. | Deployment owner evaluates CDN use for public static/editorial media before production where hosting supports it; do not add CDN configuration in Home feature code. Deferral is acceptable because existing media delivery remains functional and no production result is claimed. | Before production, verify chosen CDN/cache behavior, URLs, MIME, cache keys, and representative transfer results. |
| 15. Background Job Queue | NOT APPLICABLE | Home request is read-only. Existing media derivative generation occurs in the established media pipeline, outside Home page rendering. | Do not queue Home rendering or introduce a Home job. Keep media processing in the existing ingestion pipeline. | Confirm Home request does not dispatch jobs and media derivatives are prepared independently. |
| 16. Redis Caching | DEFERRED | Home has a small focused payload, while prices and publication state must remain current. No measured Home cache bottleneck is available before implementation. | Do not add Redis/cache for this feature without measured request/database evidence and explicit staleness/invalidation design. Revisit only if production or representative load measurements show need; owner is future performance/infrastructure review. Deferral avoids stale prices/content and extra infrastructure now. | Record response/query timings first; if a cache is proposed, test invalidation and freshness for Product/Collection publication and prices. |
| 17. Brotli / Gzip | DEFERRED | Compression is generally configured by web server/proxy/deployment, not by the Home component. The isolated feature worktree cannot establish production compression. | Deployment owner verifies text response compression during environment release review; do not change server configuration here. Deferral is acceptable for feature planning because it is deployment-owned and is not a Home-specific code control. | Inspect production-like response headers and transferred sizes for HTML, JS, and CSS before release. |
| 18. Browser Caching | APPLICABLE | Home uses public static/editorial and responsive Product media; cache behavior affects repeat navigation and asset bytes. | Reuse existing immutable/versioned asset and media cache policy; avoid mutable URLs with long-lived immutable headers. Confirm dynamic Home data is not incorrectly cached across price/publication changes. | Inspect response cache headers for static, product, and Inertia responses; test repeat visit and changed public data behavior. |
| 19. Database Connection Pooling | DEFERRED | Connection pooling is an infrastructure/deployment concern and no Home-specific connection exhaustion evidence exists. | Do not add pooling or change database topology. Infrastructure owner revisits if measured concurrency/connection limits justify it. Deferral avoids unneeded architecture changes for one read-only route. | In deployment architecture review, inspect connection limits, worker model, peak concurrency, and pool health. |

## Domain 04 — Database & Backend Performance Engineering

| Standard | Classification | Home V2 evidence | Required implementation action | Validation evidence |
|---|---|---|---|---|
| 20. N+1 Query Prevention | APPLICABLE | Home resolves selected Products, current Price, media, and one Collection; serializer relationships can otherwise query per card. | Eager-load only required relationships and ensure focused selection/serialization does not perform per-item queries. | Feature-test query listener or database query log confirms bounded queries as featured selection varies from zero to three. |
| 21. Database Indexes | APPLICABLE | Selection will resolve Products and Collection by slug and filter public/active state using existing schema. | Inspect current indexes/query plan for the actual Home query. Add no index unless an evidence-backed query plan demonstrates need; schema changes require separate review. | Capture generated SQL and `EXPLAIN`/query plan against representative data; document if existing indexes suffice. |
| 22. OpenTelemetry / Observability | DEFERRED | No Home-specific telemetry requirement or production observability setup is established in this feature baseline. | Use existing logs/devtools for implementation validation; do not introduce OpenTelemetry solely for Home. Future platform owner revisits if production observability needs require it. Deferral is acceptable because the route has no new background workflow or critical mutation. | Record available server timings/errors and browser evidence; production readiness review identifies required telemetry separately. |
| 23. SSR / Static Generation | NOT APPLICABLE | Home V2 is planned within the existing Laravel/Inertia page architecture; there is no measured evidence that warrants a new rendering architecture. | Preserve the existing Laravel/Inertia page architecture. Do not introduce SSR or static generation for Home V2 without measured evidence and a separately approved architectural decision. | Confirm the Home implementation remains within the existing page architecture unless a separate evidence-backed architecture decision is approved. |

## Domain 05 — JavaScript & Resource Optimization

| Standard | Classification | Home V2 evidence | Required implementation action | Validation evidence |
|---|---|---|---|---|
| 24. Third-Party Script Optimization | APPLICABLE | Home does not require third-party scripts; any new tracker/widget would add main-thread and privacy cost. | Add no third-party script for Home without separate purpose, privacy, and performance review. | Inspect rendered script requests and production network log; identify any third-party origin. |
| 25. Dependency Cleanup | APPLICABLE | Legacy cinematic Home uses scene dependencies, but GSAP/ScrollTrigger and frame assets are shared with InitialLoader or other pages. | Add no animation dependency. Stop Home imports of obsolete scenes; remove a package/asset only after repository-wide usage search proves it unused. | Search imports/build graph and run Home plus InitialLoader/other feature regressions before any separate cleanup. |
| 26. API Request Timeouts | NOT APPLICABLE | Home has no planned client-side API call or mutation; initial page navigation uses existing Inertia behavior. | Do not create Home-specific request timeout/retry logic. Any future remote Home interaction must define bounded request behavior in its own review. | Network inspection confirms no custom Home API requests. |
| 27. Self-hosted Fonts | APPLICABLE | Approved identity uses existing Manrope/body and headline styling; font loading influences text rendering and layout stability. | Reuse the existing locally served font setup; do not add external font services or new font files without approval and subset/weight review. | Network trace confirms local font source, successful loads, and no late font-induced layout shift. |

## Domain 06 — Scalability, Monitoring & Performance QA

| Standard | Classification | Home V2 evidence | Required implementation action | Validation evidence |
|---|---|---|---|---|
| 28. Load Balancing | DEFERRED | Load balancing is deployment topology; the Home route introduces no new stateful service. | Do not add load balancing for Home. Deployment owner evaluates it only against traffic/availability architecture. Deferral is acceptable because the feature can run on the current app topology and makes no scale claim. | Revisit in production architecture review using traffic, availability, and capacity evidence. |
| 29. Real User Monitoring | DEFERRED | No Home V2 users or production field data exist before implementation/release. | Do not invent RUM measurements or add a vendor just for this feature. Product/performance owner may evaluate approved RUM after launch and privacy review. Deferral is acceptable because lab verification can cover pre-release behavior but cannot substitute for field data. | If RUM exists or is approved, collect field LCP/INP/CLS at p75 by mobile/desktop with sample and privacy limits documented. |
| 30. Device / Network Testing | APPLICABLE | Approved Home compositions cover 320, 375, 390, 430, and 1440 widths; constrained network can alter image timing. | Run real Chrome visual/network QA at those widths, include reduced motion and at least one constrained-network check, and inspect horizontal overflow. | Playwright/Chrome evidence records viewport, network profile, requests, console, overflow, and screenshots. |
| 31. Server Location / Network Latency | DEFERRED | Server location and user-to-origin latency are deployment facts unavailable from this local feature baseline. | Do not change hosting location. Deployment owner assesses geography/latency using production-like or field evidence. Deferral is acceptable because no location-specific defect is established. | Before production conclusions, record serving region, test locations, RTT/TTFB method, and sample limitations. |

## Counts and Home V2 performance constraints

| Classification | Count |
|---|---:|
| APPLICABLE | 13 |
| NOT APPLICABLE | 10 |
| DEFERRED | 8 |
| **Total** | **31** |

The feature-specific constraints are: one likely LCP Hero image with responsive candidates and reserved geometry; correct `srcset`/`sizes`; existing responsive ProductMedia derivatives; eager Hero and lazy below-fold media; no broad legacy catalog payload; focused database columns and bounded queries; stable low-cost React rendering; no frame sequences, cinematic canvas, unnecessary animation dependency, or long scroll-scrub scene; no gap for absent Promo; preserve reduced-motion behavior; use existing local fonts; and collect actual network/request and layout evidence. The approved targets are **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1**. They are targets, not current results.

## HOME V2 IMPLEMENTATION REQUIREMENTS

- [ ] The Home payload contains only selected Home data, not the full public catalog.
- [ ] The Hero has responsive image candidates, accurate `sizes`, intrinsic dimensions/aspect ratio, and is the only Home image given eager/high-priority treatment unless later evidence approves another.
- [ ] Below-fold media is lazy-loaded; absent Promo creates no markup or layout gap.
- [ ] Product media uses the existing ProductMedia manifest/derivative path; no second product-media pipeline is introduced.
- [ ] Home selection queries load only required fields/relationships and do not create N+1 queries.
- [ ] Home remains on the existing Inertia route-level split; no new dependency, frame sequence, canvas playback, or long scroll-scrub scene is introduced.
- [ ] Static content remains complete with JavaScript motion disabled and with `prefers-reduced-motion: reduce`.
- [ ] Browser caching, font source, failed requests, request count, and transferred image bytes are inspected and recorded.
- [ ] The 320/375/390/430/1440 responsive matrix and a constrained-network run are captured in real Chrome.
- [ ] LCP candidate/LCP, CLS, and relevant interaction responsiveness are measured after implementation with environment, method, and sample limits recorded; no target is claimed met without evidence.

## HOME-11 evidence plan

HOME-11 validates implementation against the approved Performance/Security applicability decisions. It should collect: selected Hero LCP candidate and timestamp; image `currentSrc`, `srcset`, `sizes`, MIME, dimensions, request count, and transferred bytes; eager/lazy timing; response cache and font behavior; Home Inertia payload fields/size; relevant database query count/plan; LCP and CLS observations; an appropriate interaction responsiveness observation; console/network failures; reduced-motion outcome; and real Chrome results at 320/375/390/430/1440 plus constrained network. Record build, dataset, browser/device, network profile, method, and limits. These measurements are future validation evidence and are not reported as achieved here.
