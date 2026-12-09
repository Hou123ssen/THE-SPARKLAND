# The Sparkland — Home V2 Technical Specification

**Status:** HOME V2 TECHNICAL SPEC — APPROVED
**Home V2 Design Spec:** HOME V2 DESIGN SPEC — APPROVED
**Baseline:** `ff9cf96b181a3603c7505d4eff63452b8732fc0c`
**Scope:** Laravel + Inertia + React storefront implementation plan; no Admin/CMS implementation

## 1. Scope and authority

This specification maps the approved Home V2 PRD and Design Spec onto the repository architecture discovered at the baseline above. The approved reference and Design Spec govern Home composition, including the mobile-to-split transition. Existing Sparkland UI contributes only the approved identity, reusable behavior, and engineering/accessibility requirements described by the Design Spec. Shop is not a layout source.

This Technical Spec is approved for implementation within its defined scope. It does not approve merge or final release, resolve open content/media/route decisions, or authorize additional architecture. No application code, migrations, Admin routes, authorization system, campaign scheduler, or media-upload architecture is created by this document. Home V2 remains a Candidate for merge review.

### Required phase lifecycle

Implementation must not begin immediately after Technical Spec approval. First complete and approve the Home-specific Performance and Security applicability review. For each required performance/security concern, record one outcome: **Applicable**, **Not applicable**, or **Deferred with justification**. This review is a pre-implementation gate, not a HOME-11 activity.

```text
PRD
→ DESIGN SPEC
→ TECHNICAL SPEC
→ PERFORMANCE + SECURITY APPLICABILITY
→ HOME IMPLEMENTATION
→ STATIC VISUAL QA
→ MOTION
→ PERFORMANCE / ACCESSIBILITY VALIDATION
→ FINAL REGRESSION
```

The initial Home editorial source described below remains deliberately small and temporary. It is not a general content framework.

## 2. Existing architecture evidence

### Request and render flow

- `GET /` is named `home` and resolves to `HomeController`.
- `HomeController` currently calls `PublicCatalog::all()` and passes the result to Inertia as `catalog`.
- `resources/js/Pages/Home.jsx` accepts `catalog` under an unused alias and renders only `Hero` and `Collection`.
- `resources/js/app.jsx` resolves Inertia pages from the page directory. The app-wide `CommerceProvider` and `InitialLoader` wrap the page shell; they are not part of Home’s page data contract.
- Existing canonical storefront routes include `/shop`, `/collections`, `/collections/{slug}`, and `/products/{slug}`. There is no About route. Search is not a working route in the inspected route set.

### Product, collection, and media domains

- Products have active/status/publication fields, unique slugs, variants, SKUs, and collection membership. Product-card truth must come from the public product/price/media domain, not copied editorial strings.
- `StorefrontCatalog` centralizes public product visibility and serializes the first ordered active variant/SKU with an unambiguous current price and responsive media. Shop and Collection catalog services extend it. It is paginated/faceted in those contexts and should not be reused as a Shop page or queried through its page contract for Home.
- `ProductMediaManifest` and `ProductMediaSelector` expose product/variant media, responsive fallback/WebP/AVIF derivatives, dimensions, and alt text. `StorefrontProductCard` already consumes that contract and links to the canonical product route.
- `Collection` exposes canonical name, slug, description, active state, and ordering. `CollectionDiscovery` already serializes active collections and canonical `/collections/{slug}` destinations. There is no dedicated Home editorial cover relationship on Collection.
- The responsive derivative pipeline is product-media oriented: `ProductMediaIngestor` requires a Product and optional Variant; `ProductMediaManifest` selects `ProductMedia`. A reusable Admin upload relationship for non-product editorial assets does not currently exist.
- A generated `PublicResponsiveImageManifest` and `ResponsivePublicImage` serve tracked public-image masters with responsive WebP candidates. This is distinct from the database-backed product media manifest.

### Current Home and legacy test coverage

The legacy Home `catalog` payload contains every public Collection and its visible products in the old `ProductImage`/decimal-price shape. The current Home component does not use it. `CatalogFoundationTest` covers both the `PublicCatalog` service contract and an HTTP Home response that expects the legacy `catalog` prop. The latter becomes a migration point; service tests should not be discarded just because the Home page changes.

No Admin routes, Admin models/roles/policies, general settings system, campaign model/scheduler, or shared Footer component were found in the inspected baseline. Do not invent those systems as a side effect of Home storefront work.

## 3. Recommended request and component architecture

### Server composition

Keep `HomeController` thin. Replace its broad legacy payload with a focused `HomePageData` application service that assembles one stable `home` prop from:

1. a small, feature-local, server-side, structured, deterministic Home editorial configuration for approved copy, media references, CTA labels/destinations, and selected domain slugs;
2. a focused Home catalog selector that resolves selected Products and the selected active Collection through existing domain services/rules;
3. an optional Promo value, which is `null` when no approved valid campaign data is supplied.

For the first static storefront implementation, keep the configuration behind the `HomePageData` serialization boundary so a future Admin-backed source can replace it without changing the stable `home` contract. It must remain small, feature-local, server-side, structured, and deterministic. It is only a temporary source for approved initial Home content. It must not become a general CMS abstraction, arbitrary page-builder infrastructure, environment-variable content system, arbitrary HTML/CSS configuration, or repository-wide content framework. Do not add extra abstraction unless implementation evidence requires it.

### React composition

Keep `resources/js/Pages/Home.jsx` as the route-level composition point. It receives `home`, renders the shared Navbar once, then composes focused Home-only sections in the Design Spec order, followed by the footer integration. Suggested feature-local structure:

```text
resources/js/Pages/Home.jsx
resources/js/Sections/HomeV2/
  HomeHero.jsx
  PromoPanel.jsx
  StartExploring.jsx
  FeaturedFrames.jsx
  FeaturedCollection.jsx
  BrandStory.jsx
  CommerceConfidence.jsx
  FinalCta.jsx
  HomeFooter.jsx (only if no approved shared Footer is available)
```

Use small section components with explicit props. Do not create a universal section registry, arbitrary page-builder blocks, generic styling engine, or one component that interprets all content. A section with no valid data returns no markup, including no reserved spacing. Home section components own Home composition; existing design tokens and shared behavior remain separate.

The current Hero renders the Navbar internally. The replacement must avoid rendering Navbar twice: the new Home composition owns one shared Navbar instance. The global `InitialLoader` and `CommerceProvider` remain in `app.jsx` and are not moved into the Home page.

### Footer integration

No shared Footer was found in the baseline. Recheck before implementation. If a shared Footer is introduced elsewhere and approved, consume it. Otherwise a small `HomeFooter` is acceptable for this page and should contain only real, approved routes and legal/utility content. Do not add inactive About, Journal, Search, social, or legal destinations to make the visual row look full.

## 4. Inertia data contract

Replace the legacy `catalog` prop with one narrow `home` view model. Section content and product/collection facts stay separate in the server assembler; the browser receives already filtered display data, not all catalog records.

Illustrative shape (contract proposal only):

```json
{
  "home": {
    "hero": {
      "headline": "approved copy",
      "supportingCopy": "approved copy",
      "media": { "src": "/images/home/hero.webp", "alt": "...", "width": 1600, "height": 900, "sizes": "...", "objectPosition": "center" },
      "cta": { "label": "Shop All Frames", "href": "/shop" }
    },
    "promo": null,
    "startExploring": { "shop": {}, "collections": {} },
    "featuredFrames": { "primary": {}, "supporting": [] },
    "featuredCollection": null,
    "brandStory": {},
    "commerceConfidence": [],
    "finalCta": {},
    "footer": { "links": [] }
  }
}
```

The concrete fields for each visual block should match the Design Spec, but the following boundaries are required:

### Domain-derived Product data

Each serialized product card contains only what the Home needs:

- `id`, `slug`, `name`;
- `price: { amount_minor, currency }` and optional valid compare-at value from the current unambiguous Price;
- an optional small set of public variant attributes if the design needs them;
- `media: { alt, responsive }`, using the existing ProductMedia manifest shape;
- canonical `href` derived from the product slug and the `products.show` route.

Do not copy product name, amount, currency, product status, or PDP destination into editorial Home copy. Do not send a stale decimal `products.price` as a replacement for the authoritative minor-unit Price. Do not turn stock status into an unsupported marketing claim.

Only select Products that satisfy current public visibility: active Product, active status, published now (or null publication date), and at least one active Variant/SKU per established catalog rules. Home cards also need an unambiguous current price and usable product media; if either is absent, omit that selection and continue with the next valid configured selection. “Available” here means eligible for public display under those rules; inventory/backorder purchaseability remains the commerce domain’s authority and is not redefined by the Home view model.

### Domain-derived Collection data

The selected collection object contains `id`, `slug`, canonical `name`, optional canonical `description`, and a canonical `/collections/{slug}` `href`. Resolve it only when the Collection is active. Do not duplicate its name/description in Home editorial content when they are intended to display as canonical collection facts.

### Home editorial fields

Hero copy/media; Start Exploring labels, supporting copy and imagery; featured selection ordering; Featured Collection story and dedicated editorial media; Brand Story copy/media; verified Commerce Confidence copy; Final CTA; and footer link selection are editorial/presentation fields. These may begin in simple configuration or approved public assets. Copy remains subject to the PRD’s business-truth and approval rules. Do not put arbitrary HTML, CSS, fonts, animation settings, or arbitrary external URLs in this contract.

### Future Admin-managed fields

The fields above that the PRD marks Admin-manageable should eventually be editable: Hero; Promo; Start Exploring content/media; product and Collection selections; Featured Collection editorial copy/media; Brand Story; approved Commerce Confidence messages; and Final CTA. The Home prop contract should remain stable while the server-side source changes. Admin may select domain IDs/slugs and constrained presentation options, but cannot alter section structure, arbitrary style, typography, or animation.

The Featured Frames selection contract is one primary product reference plus an ordered list of zero to two supporting references. Resolve each reference against current public domain data on every request; skip missing, inactive, unpublished, price-ambiguous, or media-invalid selections. If primary is invalid, promote the first valid selected product. Deduplicate repeated references. If no valid products remain, omit the entire section. This selection shape is not a database schema.

## 5. Focused catalog selection and legacy prop migration

Recommended first implementation boundary: add a focused Home selector that extends/reuses `StorefrontCatalog`’s protected public visibility, relationship loading, media manifest, and product serializer, then applies Home’s ordered selected product slugs and stricter “card has current price and usable media” filter. It must not call `ShopCatalog::page()` (filters, facets, pagination) or duplicate price/variant/media truth. If reuse through subclassing proves too coupled in a focused test, stop and return that evidence for review before copying the rules.

For the selected Collection, use the active canonical Collection query/`CollectionDiscovery` rules and serialize only that item. Do not load every Collection’s products for Home.

`PublicCatalog::all()` currently has no Home frontend consumer and sends a broad legacy payload. Before removing the Home `catalog` prop in HOME-01, perform and record a repository-wide usage search classifying every use of `PublicCatalog::all()`, the Home `catalog` Inertia prop, related legacy Home HTTP contract assertions, and shared/runtime consumers that may depend on the payload.

If another runtime consumer is found, stop the contract removal and report the evidence for review. If no other runtime consumer exists, the Home HTTP contract may migrate to the narrow `home` prop. Proposed migration:

1. Add Home V2 data tests and make the new focused contract the Home HTTP response.
2. Replace `test_home_inertia_response_contains_the_legacy_compatible_catalog_shape` with assertions for the `home` prop, public filters, canonical destinations, safe invalid-selection handling, and `catalog` absence.
3. Keep `PublicCatalog` service coverage while the service exists. Do not delete the service merely because Home stops consuming it; any later service removal requires a separate repository-wide usage and deployment-compatibility review.
4. Do not delete legacy tests as a shortcut; retain service tests while the service exists and migrate only the Home HTTP contract if the usage gate passes.

`CatalogFoundationTest` must continue to protect collection/product membership, media normalization, current catalog visibility rules, and the new Home contract. Legacy `ProductImage` backfill behavior may remain tested independently even when Home no longer consumes it.

## 6. Featured Collection and editorial-media boundary

Current Collection data supplies identity, description, status, and route, but not a dedicated Home editorial cover. The product media pipeline is explicitly product/variant-associated, so a Collection cover should not be fabricated from a product image or added to the Collection model in this phase without an approved decision.

For initial static implementation, the selected active Collection comes from canonical data while its approved Home editorial image/story come from the Home editorial source. The serialized section is `{ collection, editorial: { copy, media }, href }`. If either the Collection is unavailable or required media/content is invalid, omit the section cleanly. Later Admin work can define how editorial media is associated and processed using the existing media architecture where appropriate; this spec does not invent that schema.

## 7. Optional Promo boundary

Frontend contract: `promo: null | { title, supportingCopy?, media?, cta?, theme }` where `theme` is a small approved enum and `cta.href` is a known approved internal destination. In the first Home implementation, pass `null` unless actual approved campaign content exists. React omits the entire panel for `null`; there is no empty wrapper or reserved gap.

If a payload is incomplete, has invalid media, or has an invalid destination, the server assembler should suppress the unsafe CTA or the whole panel according to the required campaign content. The client renders only the validated result and never invents a fallback offer. Campaign activation dates/time zones, scheduler, storage, Admin UI, and authorization are later Campaign/Admin scope; no campaign schema or client-side countdown/scheduling is introduced here.

## 8. Media strategy

### Hero / LCP

- The Hero is the single likely Home LCP image. Use a responsive image with explicit intrinsic dimensions (or an equivalent reserved aspect ratio), meaningful alt text when informative, and the art-directed focal position from the Design Spec.
- Use `srcset`/`sizes` based on the approved Home composition and actual rendered slot width. Do not copy Shop `sizes` values blindly; verify actual selection at 390px and 1440px.
- Give only the one genuine above-the-fold Hero image eager/high fetch priority. Do not preload a logo or multiple Home images without measured evidence; avoid duplicate resource hints.
- Do not gate page content or Hero visibility on image JavaScript callbacks. Native image loading and normal fallbacks keep the page usable.

### Product and collection media

- Featured product cards consume `ProductMediaManifest`’s responsive fallback/WebP/AVIF candidates and dimensions, following the existing `StorefrontProductCard` pattern or a narrow Home wrapper around it.
- Product eyewear uses the established product-safe crop/contain behavior; lifestyle imagery uses `cover` with approved per-asset focal positioning.
- The static `ResponsivePublicImage`/manifest is appropriate for tracked public editorial assets only when those assets are included in its deterministic generator/manifest. Do not hand-build invalid srcsets or duplicate a product media pipeline.

### Below-fold and fallback behavior

- Hero and any other genuinely above-the-fold media may load eagerly; all below-fold product/editorial media use native lazy loading and async decoding unless browser measurements justify an exception.
- Keep image width/height/aspect ratio in props before load to prevent CLS. `sizes` must match the actual Home slot at 320, 375, 390, 430, and 1440px.
- If an optional image is missing or fails, preserve meaningful text/CTA with the Design Spec’s neutral visual fallback. An unavailable primary Hero asset must never create an empty black box or conceal the CTA.
- Static editorial assets can be versioned public files for the first implementation, but the content source should reference them through the server contract, not spread asset paths through unrelated components. A future Admin upload path must validate type, size, dimensions, alt text, storage visibility, and derivative readiness before exposure.

No Home media architecture should expose private originals. The current product manifest exposes public derivative URLs and uses public originals only as a legacy fallback where allowed; Home should prefer generated public derivatives.

## 9. Legacy cinematic transition and dependency disposition

The current `Home.jsx` renders `Sections/Hero/Hero.jsx` and `Sections/Collection/Collection.jsx`. The Home replacement stops rendering both; it does not delete their files/assets or remove packages globally in the same implementation step.

| Legacy item | Current evidence | Home V2 disposition | Cleanup boundary |
|---|---|---|---|
| `Sections/Hero/Hero.jsx` | 80-frame canvas scene, GSAP/ScrollTrigger, Lenis, `CinematicFrameBuffer`, and currently embeds Navbar | **Stop using from Home**; replace with static responsive HomeHero | Candidate for later cleanup after all imports, browser tests, and initial-loader dependencies are checked |
| `Sections/Collection/Collection.jsx` | 80-frame canvas scene, GSAP/ScrollTrigger and `CinematicFrameBuffer` | **Stop using from Home** | Candidate for later cleanup after route/tests/assets are audited |
| `CinematicFrameBuffer.js` | Imported by those two Home sections in source search | **Candidate for later cleanup**, not deleted now | Re-run repository-wide usage search after replacement; sequence tests must be updated first |
| `Lenis` dependency | Direct import currently found in Home Hero only | **Candidate for later cleanup**, not removed in this feature by assumption | Verify all source, scripts, build and lockfile usage first |
| GSAP | Used by Navbar, InitialLoader, Shop, ProductShow, CollectionShow, CheckoutStepper, OrderSuccess and motion utilities in addition to Home | **Shared / must preserve** | No package removal in Home work |
| ScrollTrigger | Used by Home and other product/storefront motion paths | **Shared / must preserve** | No global removal |
| Canvas API | Used by old Home scenes and the independent InitialLoader | **Shared / must preserve** | Preserve InitialLoader Signal Build and its canvas behavior |
| `hero-sequence` assets | InitialLoader requests Hero frame 001; scripts and E2E tests also reference the sequence | **Shared / must preserve** | Do not delete or rename as Home cleanup |
| `collection-sequence` assets | Old Home Collection scene plus `sequence-loading` E2E assertions reference them | **Candidate for later cleanup** | Update/replace tests, search all references, and separately review asset ownership before removal |
| `sequence-loading.spec.js` and sequence assertions elsewhere | Verify old Home sequence requests and scrolling behavior | **Replace obsolete Home assertions** while retaining relevant InitialLoader tests | Keep `initial-loader-lifecycle` coverage for document-entry Brand Intro; update `shop-lcp`/storefront assumptions rather than removing blindly |

The app-wide `InitialLoader` is separate from Home’s cinematic Hero. It uses GSAP and the first `hero-sequence` frame for the document-entry Signal Build. Home V2 must not disable or replace it. The Brand Intro remains document-entry behavior; local asynchronous requests continue to use their existing request-loading path.

## 10. Motion implementation boundary

Implement only the approved Design Spec intent: CSS transitions for simple hover/press behavior; opacity and small translate/scale for optional reveals; limited parallax only where explicitly justified and tested. Prefer CSS or existing lightweight browser mechanisms; do not add an animation dependency. IntersectionObserver may be used for an optional reveal or near-viewport work only if the static layout already renders complete content and the observer disconnects cleanly.

Do not use GSAP/ScrollTrigger/Lenis as a reason to rebuild scroll narratives. No frame sequence, canvas playback, global smooth-scroll requirement, large pinned scene, or long scroll-scrub timeline is part of Home V2. Under `prefers-reduced-motion: reduce`, all text, media, buttons, and routes appear in their final static state without waiting for JS or animation.

## 11. Performance and accessibility architecture

The PRD targets are **targets, not measured results**: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1. Home V2 follows the performance requirements already approved in its PRD. The six Performance Engineering domains / 31-standard applicability review and relevant Security applicability review remain mandatory before HOME-01, with each concern classified **Applicable**, **Not applicable**, or **Deferred with justification**. This Technical Spec records architecture risks but is not that applicability review or matrix.

The isolated Home V2 worktree does not contain the repository-wide V2.2 performance governance files. A separately reviewed V2.2 governance candidate exists, but it is not ACTIVE in this worktree and must not be treated as active repository policy until its integration/activation process is completed.

| Area | Home V2 risk | Technical control |
|---|---|---|
| LCP | Large or late Hero asset; unnecessary preload | One selected responsive Hero image, correct `sizes`, intrinsic dimensions, eager/high priority only for that image, no JS readiness gate |
| Image bytes | Full-resolution originals or multiple above-fold images | Existing responsive derivatives/manifest, correct crop sizes, lazy below-fold images, verify network requests in real Chrome |
| JavaScript | Heavy motion packages and large page data | Small feature-local sections; narrow Inertia props; no new dependencies, carousels, or frame loops |
| Render/hydration | Whole legacy catalog sent although Home displays only selected content | Focused `home` view model; no all-products payload; stable primitive props |
| Below-fold | Early requests for editorial/product media | Native lazy loading; near-viewport loading only if measurements justify it |
| CLS | Images/cards without reserved geometry; optional campaign gap | Width/height or aspect ratio in contract; null sections render no wrapper/gap |
| Main thread | ScrollTrigger, continuous parallax, repeated layout reads | Static-first render; transforms/opacity only for optional short motion; no continuous scene |
| Dependencies/third parties | Keeping Home coupled to scene runtime | Replace Home scene imports; preserve shared packages until reference search confirms no other users |

Engineering implementation must use semantic headings (one page H1), links for navigation, buttons for actions, visible keyboard focus, sufficient text contrast, useful alt text, and minimum 44px touch targets where practical. Content remains available without animation or JavaScript choreography. React text fields render as text; no `dangerouslySetInnerHTML`. Future editable destination fields must use an allowlist of existing internal routes or an explicitly approved safe-link policy, validated server-side. Do not expose Admin or campaign authoring through the public Home route.

## 12. Responsive implementation contract

Implement composition from the approved Home V2 reference and Design Spec at 390px and 1440px, with regression checks at 320px, 375px, and 430px. The mobile-to-split transition is a Home-specific decision established by the reference and static QA; an existing project breakpoint is reusable only if it produces that composition and is not authoritative by itself.

Use the same server content contract at each width; CSS/art direction controls composition. Keep `min-width: 0`, natural text wrapping, reserved media geometry, product-safe crops, and no fixed-width child that can overflow. No auto-carousel. CTA destinations remain visible and usable. Test that optional `promo` and unavailable selections leave no empty area. Do not alter Shop, Collections, PDP, Bag, or Checkout layouts to implement Home responsiveness.

## 13. Testing plan (before implementation)

### Laravel / Inertia feature coverage

Add a focused `HomePageTest`/Home data-service tests for:

- `/` resolves `Home` with the narrow `home` prop and no legacy `catalog` prop;
- selected public Product ordering produces one primary and at most two unique supporting cards;
- inactive, draft, future-published, missing, deleted, price-ambiguous, or media-invalid selections are safely skipped;
- product labels/prices/media/PDP href come from current domain serialization;
- no valid primary selection omits Featured Frames cleanly;
- only active selected Collection is exposed with its canonical route; inactive/missing collection omits that section;
- `promo: null` renders no Promo payload/section; absent optional copy/media does not create invalid CTA data;
- no broad `PublicCatalog::all()` payload is queried for Home after migration.

Retain `CatalogFoundationTest` public catalog/media and visibility coverage where those contracts remain in use. Replace its single legacy Home HTTP-shape assertion with the new Home V2 contract only when the controller changes. Do not delete `PublicCatalog` tests or tests unrelated to Home.

### Real Chrome / Playwright coverage

Use the retained Playwright Test configuration (real Chrome channel, serial projects, evidence outside the Vite-watched worktree) and add Home V2 storefront coverage for:

- Home document route renders, Hero and navigation are visible/usable;
- Hero CTA reaches `/shop`;
- Start Exploring links reach `/shop` and `/collections`;
- each valid featured card reaches its matching PDP;
- Featured Collection reaches the canonical Collection Detail route;
- absent Promo and invalid/empty optional sections do not leave blank gaps or broken content;
- no horizontal overflow at 320, 375, 390, 430, or 1440×1200;
- reduced motion renders complete, usable Home without reveal waits;
- console/network check has no unexpected errors, 404s, or failed media requests.

Tests that currently assert Hero/Collection sequence download timing must be rewritten for Home’s selected responsive media and idle request set. Preserve `initial-loader-lifecycle` coverage for the global Brand Intro. Record normal-speed video for any later approved motion implementation.

### Regression boundary

Run existing Shop, Collections, PDP, Cart, Checkout, and checkout/order suites after implementation. Home-specific work must not change their routes, data contracts, or page layout. This spec phase runs no tests because no application code is changed.

## 14. Implementation tickets

1. **HOME-01 — Home V2 shell / page rhythm:** Replace the Home page composition, preserve one shared Navbar, define focused `home` prop boundary, stop rendering old scenes. Keep document-entry InitialLoader.
2. **HOME-02 — Hero:** Static responsive image/copy/CTA; resolve approved source asset and sizes/focal point; verify one LCP candidate.
3. **HOME-03 — Start Exploring:** Two distinct navigation panels with existing canonical destinations.
4. **HOME-04 — Featured Frames:** Ordered selected slugs through focused public catalog selection; primary plus up to two valid support cards.
5. **HOME-05 — Featured Collection:** Active canonical Collection plus separate approved Home editorial image/story; omit safely if invalid.
6. **HOME-06 — Brand Story:** One approved value statement and exactly one editorial image.
7. **HOME-07 — Commerce Confidence + Final CTA + Footer integration:** Use verified claims only; integrate shared Footer if it exists, otherwise the approved narrow HomeFooter.
8. **HOME-08 — Responsive consolidation:** Tune against the reference at 390/1440 and verify 320/375/430; Home breakpoint chosen by reference match, not inherited automatically.
9. **HOME-09 — Static visual QA:** Real Chrome, screenshot comparison against approved reference, keyboard/focus checks, no motion layer yet.
10. **HOME-10 — Motion layer:** Add only approved lightweight motion after static approval, with reduced-motion static behavior.
11. **HOME-11 — Validation against the already-approved Performance/Security applicability decisions:** Validate the implemented Home against the approved applicability outcomes; collect appropriate image/request, LCP/INP/CLS and other required evidence; verify accessibility and reduced-motion behavior. Do not use this ticket to perform the first applicability review.
12. **HOME-12 — Final regression / acceptance:** Laravel feature suites, Playwright matrix, unaffected commerce regressions, independent review and explicit Owner acceptance.

No ticket in this sequence implements Admin Foundation, campaign storage/scheduling, general CMS, or new authorization.

## 15. Material technical decision table

| Decision | Existing evidence | Proposed approach | Risk | Approval needed |
|---|---|---|---|---|
| Replace broad `catalog` prop | Home React ignores it; Controller sends all public Collections/products; legacy test asserts the payload | Replace with narrow `home` prop and targeted tests; retain service coverage until usage review | Breaking hidden consumers if any exist outside inspected routes/tests | PM accepts contract before HOME-01; verify application-wide Inertia consumers |
| Featured product source | `StorefrontCatalog` centralizes visibility, Price and responsive product media | Focused Home selection reuses protected shared rules and filters invalid card data | Coupling to protected serializer or different “public” rules | PM reviews if subclass approach fails targeted tests; no duplicated rules without review |
| Initial merchandising references | No Home selection schema or Admin exists; products have unique slugs | Small, feature-local, server-side structured configuration with ordered slugs, consumed only behind `HomePageData`; later Admin source replaces it behind the same payload | Config changes require deploy until Admin exists | Owner approves actual featured selections/copy; no schema approval now |
| Featured Collection editorial cover | Collection has no dedicated cover/media relation; Product media is product-scoped | Keep canonical Collection identity separate from Home editorial media; use approved static asset for first pass | Asset lifecycle remains manual until future Admin/media boundary | PM approves initial asset/content source; Admin association deferred |
| Optional Promo data | PRD requires optional campaign but baseline has no campaign model/scheduler | `promo: null` until approved data source exists; renderer has no empty-space behavior | Campaign cannot be edited/scheduled in initial phase | No campaign schema here; separate Admin/Campaign approval required |
| Editorial content source | Existing Shop has temporary front-end presentation constants, no CMS/settings architecture | Keep Home content grouped behind server-side Home data assembly/config; no universal CMS | Static values still need release to change | PM approves initial source; Owner approves all final copy |
| Product selection edge cases | Current public filter does not by itself guarantee unambiguous current price/media | Filter selected cards by current valid price and usable media; skip, promote, dedupe, or omit per contract | An item with no price may be a future special offer | Owner/commerce confirmation before showing non-standard price states |
| Responsive breakpoints | Design Spec makes Home transition reference/QA authoritative; existing project thresholds are implementation details | Validate exact Home split against approved reference; reuse threshold only when it matches | Visual drift if copied from another feature | PM visual review at 390/1440; Owner approval for material deviation |
| Cinematic cleanup | Old scenes have test references; GSAP/ScrollTrigger/InitialLoader have other usages; Hero sequence is used by InitialLoader | Stop old scenes from rendering; defer deletion/package/assets cleanup to separate usage-reviewed change | Premature deletion breaks Brand Intro/tests/other pages | No deletion now; separate cleanup approval after reference search |
| Footer | No shared Footer component found in the baseline | Recheck at implementation; use shared Footer if one exists, otherwise narrow HomeFooter with real links | Accidental duplicate footer/navigation policy | PM approves content/routes; do not create a universal footer framework |

## 16. Open technical decisions

1. Approve the initial Product slug selection and Collection slug from live public catalog records; none is frozen by this spec.
2. Approve the actual Home Hero and editorial image files, focal points, alt text, dimensions, and responsive derivatives.
3. Decide the initial config-backed editorial source during implementation review and confirm its fields map cleanly to the future Admin content list.
4. Confirm factual Commerce Confidence statements, shipping wording/amount display, COD wording, and whether any exchange policy exists. Do not copy unverified reference claims.
5. Confirm whether any real Footer/legal routes or a shared Footer component exist by implementation time.
6. Confirm Search/About destinations before displaying active links; never render dead links.
7. Resolve future non-product editorial media ownership and derivative processing in the later Admin/media design; do not add schema in Home storefront work.
8. Before HOME-01, complete and approve the PRD-required six Performance domains / 31-standard applicability review and relevant Security applicability review, recording **Applicable**, **Not applicable**, or **Deferred with justification** for each concern. This Technical Spec is not a substitute for that pre-implementation gate.

## Review gate

This Technical Spec is approved for implementation within its defined scope, and the pre-implementation Performance/Security applicability gate is approved. Remaining open content/media/route decisions retain their stated review requirements. This does not approve merge or final release. Do not build Admin, a campaign scheduler, a general CMS, a new media upload system, or a page builder from this document. No application files were changed in this phase.
