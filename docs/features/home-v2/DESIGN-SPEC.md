# The Sparkland — Home V2 Design Specification

**Status:** HOME V2 DESIGN SPEC — APPROVED
**Feature status:** Home V2 remains a V2.2 Candidate
**Baseline reviewed:** `ff9cf96b181a3603c7505d4eff63452b8732fc0c`
**Authoritative visual reference:** `references/home-v2-approved-reference.webp`
**Reference SHA-256:** `BC52FBF81B64E043C9350874E8A88CDB79FE136293498F3B4DFFC9FC9EC921BD`

## Source and authority

The canonical `docs/features/home-v2/PRD.md` is present and authoritative for product requirements. The approved reference image is present at the path above and is authoritative for page composition, section hierarchy, visual rhythm, image/text relationships, and editorial character.

The `/shop` page and the current cinematic Home were not used as layout references. Existing repository evidence is used only for shared-system facts: Manrope is the current body font; the existing display/headline treatment is Helvetica Neue/Arial Black; Sparkland Blue is `#0057C8`; the shared navigation and canonical routes exist; and product/collection media and public catalog data have existing domain paths.

### Authoritative design boundary

Home V2 inherits the approved Sparkland visual identity only for **colors, typography/text styling, and button/CTA visual language**. It does not inherit Shop or other feature rules for layout, section composition, spacing, content density, image proportions, responsive composition, page rhythm, or motion direction.

```text
Existing Sparkland UI → colors + typography + buttons
Home V2 reference → layout + composition + spacing + rhythm + responsive design + motion direction
```

The Home V2 layout is governed by the approved reference, the Home V2 PRD, and this Design Spec. Do not derive Home layout from `/shop`. Accessibility, focus visibility, keyboard usability, responsive safety, and performance remain project-wide engineering requirements; they do not require Home V2 to copy earlier feature compositions.

This document specifies presentation and interaction intent only. It does not define Admin screens, content storage, campaign scheduling architecture, authorization, or media-upload backend behavior. Proposed details absent from the reference are explicitly marked as `HOME V2 LOCAL DESIGN DECISION`; material unresolved items are marked `OWNER REVIEW REQUIRED`.

## Design intent

Home V2 is a brand-discovery and guided-commerce page. It should quickly explain the eyewear category, offer two clear discovery routes, curate a few frames, show one collection, tell one concise brand story, establish only verified purchase confidence, and end with a strong Shop action. It must not become a second Shop catalogue.

The reference establishes a clear composition: compact shared navigation; a wide photographic Hero; two distinct discovery panels; one large featured product with two supporting products; an editorial collection moment; an asymmetric brand-story image/text composition; quiet commerce-confidence rows; a full-width blue closing CTA; and a compact footer. Mobile preserves the same journey but stacks and recomposes content to keep it legible.

## A. Page rhythm

1. **Orient:** white shared navigation remains compact and persistent.
2. **Introduce:** one broad, high-impact Hero with a short headline, one supporting line, and one primary Shop action.
3. **Direct:** two visually different discovery panels, not merchandise cards.
4. **Curate:** one dominant featured frame anchors a small supporting selection; this is a short editorial edit, not a grid.
5. **Immerse:** one collection composition followed by one asymmetric brand-story pause. The story section changes the visual texture and restores breathing room after product content.
6. **Reassure:** compact factual service rows, visually quieter than the editorial sections.
7. **Convert and close:** a strong blue CTA followed by a minimal shared footer.

The rhythm alternates broad photography, split panels, compact product content, editorial whitespace, and a quiet service list. Avoid giving every section the same background, card shape, heading/divider treatment, and two-column layout. Section transitions should use spacing, image scale, and background tone rather than decorative separators everywhere. The optional campaign panel is inserted only while valid and active; when absent it contributes no wrapper, spacing, or divider.

**HOME V2 LOCAL DESIGN DECISION:** At 1440px, use a centered page container capped near 1360px with generous outer gutters. On mobile, use fluid side gutters that grow modestly from 320px to 430px. Exact gutter and section-gap values are implementation tokens for Home V2, not new global design tokens.

## B. Section matrix

| Section | Purpose | Desktop | Mobile | Media | CTA | Motion Intent |
|---|---|---|---|---|---|---|
| Navigation | Orient and expose real destinations | Shared horizontal navigation, centered brand, primary routes, utility controls | Shared compact header; menu button, centered brand, available bag/search controls | Brand mark only | Shop, Collections, real utility destinations | No entrance dependency; subtle focus/hover only |
| Brand Hero | Explain brand/category and offer a first action | Wide image-and-copy composition; copy left, subject right | Shorter image-led composition; copy and CTA remain readable over a safe text area | Wide desktop crop; tighter mobile crop | Primary Shop CTA | Short opacity/translate reveal; optional restrained image settle |
| Optional Promo | Communicate a valid temporary campaign | Compact full-width band/panel after Hero | Compact stacked band after Hero | Optional campaign media | One validated destination | Simple reveal; no timer animation required |
| Start Exploring | Distinguish catalogue browsing from curated collections | Two side-by-side, distinct visual panels | Two stacked panels with clear labels and short descriptions | One image per panel; controlled focal point | Shop All Frames; Explore Collections | Small opacity/translate or arrow response |
| Featured Frames | Present a curated edit | One large primary product beside two stacked supporting products | Primary product first; two supporting products below in a pair | Product media with reserved ratios | PDP link per product | Light hover/focus response; no auto-carousel |
| Featured Collection | Make one collection feel editorial | Large image/content split, not a product list | 320/375: media then text; 390/430: compact image/text split | One dominant editorial crop | Collection detail route | Subtle reveal or limited image settle |
| Brand Story / Editorial Moment | Explain an approved brand value and create an emotional pause | Asymmetric statement/copy and one lifestyle image | Statement → short copy → one image | Exactly one editorial lifestyle image | Optional approved destination only | Controlled text/image reveal; very limited parallax only if approved |
| Commerce Confidence | Answer factual purchase questions | Quiet three-column icon-and-copy row | Three compact stacked rows | Small service icons, no decorative photography required | Optional details only when a real route exists | None or very subtle opacity reveal |
| Final CTA | Convert after discovery and reassurance | Full-width blue panel; copy left, button right | Blue panel; copy followed by full-width button | No required media | Primary Shop action | Brief opacity/translate reveal; content immediately available |
| Footer | Close with real navigation and required utility links | Compact horizontal brand/navigation row | Stacked or wrapped links with comfortable targets | Brand mark only | Existing destinations/legal routes only | No entrance choreography |

## C. Section specifications

### 1. Navigation

**Purpose:** Give immediate orientation and access to established destinations without making Home navigation a separate system.

**1440px:** Existing Navbar infrastructure, routes, accessibility behaviour, and working utility logic may be reused where appropriate. The approved Home V2 reference remains authoritative for the Navbar's Home presentation and composition. Reusing the shared component must not force a conflicting layout from another feature onto Home V2. The reference places the Sparkland mark at the left, primary navigation across the center, and search/bag controls at the right. Keep the navigation compact relative to the Hero. Only show controls with a working destination or interaction.

**Mobile widths:** At **320px**, retain a compact menu control, centered brand, and only the available bag/search controls; never allow controls to collide with the centered logo. At **375px**, use the same arrangement with slightly more breathing room. At **390px**, preserve the reference’s centered mark and symmetric control zones. At **430px**, retain the same hierarchy rather than expanding into a desktop menu prematurely. Menu is keyboard operable, has a visible focus state, closes on Escape and route selection, and returns focus to its trigger.

**Hierarchy:** brand home link; Shop and Collections; menu on mobile; bag and search only if functional. About/Journal are not active links unless their routes are implemented and approved. The current repository has no About route and renders some navigation entries as inactive text; do not present those as working destinations.

**Media/type/CTA:** Use the existing brand logo asset and shared Navbar typography. No separate Hero-style CTA belongs in navigation.

**Motion/reduced motion:** Existing shared navigation interaction may remain. Any menu transition must have an immediate static equivalent under reduced motion; focus and open/closed semantics must not depend on animation.

**Edge cases:** Long labels must wrap or be omitted by approved navigation policy, never overlap the logo. Search and bag must not look actionable while disabled. The shared component is not redesigned solely for Home.

### 2. Brand Hero

**Purpose:** Identify The Sparkland as eyewear and provide one obvious first action.

**1440px:** Match the reference’s broad, shallow photographic banner. Place the two-line brand headline, short category/value line, and blue primary CTA in the left portion; use a fashion portrait with eyewear as the right focal subject. Keep the subject’s face and eyewear inside a safe crop area. This is a conventional image-and-copy Hero, not a pinned or scroll-controlled scene.

**Mobile:** At **320px**, use a compact landscape-to-near-square crop with headline above/over a calm part of the image and CTA fully visible without overlap. At **375px**, retain the same order and permit the headline to wrap to at most three short lines. At **390px**, align to the reference’s compact photo Hero with copy in the left/upper-left safe zone and subject on the right. At **430px**, allow more image width and copy breathing room, not a taller cinematic stage.

**Hierarchy:** brand/category heading; one concise supporting line; one dominant Shop CTA. No product cards, filters, price, or secondary CTA.

**Media:** **HOME V2 LOCAL DESIGN DECISION:** Desktop target ratio about 3.4:1; mobile target ratio about 1.85:1, with `cover` and art-directed focal positions per crop. Reserve intrinsic dimensions/aspect ratio. Text must remain legible against the selected image using an approved contrast treatment, not a heavy decorative overlay by default. Alt text describes meaningful image content; decorative treatment uses empty alt text.

**Typography/CTA:** Use the existing approved Sparkland headline/display treatment for the bold, compact heading and Manrope for the supporting line. The reference governs scale, hierarchy, line breaks, and emphasis; it does not replace the established font system. CTA uses the existing Sparkland blue and button language. Final copy is not approved here.

**Interaction/motion:** CTA navigates to `/shop`. Future motion may use a short text opacity/translate reveal and a very small media scale settle. No content may start hidden in a way that makes it unavailable if JavaScript fails.

**Reduced motion:** Render the final crop and all text immediately; no scale settle or reveal delay.

**Edge cases:** If media is absent or fails, use a calm solid off-white/blue fallback with the full text and CTA. Optional supporting copy may disappear without leaving a blank text block. Long headings wrap naturally and cannot cover the subject or CTA.

### 3. Optional Promo Campaign Panel

**Purpose:** Surface only a currently valid, business-approved campaign.

**1440px and mobile:** When present, it sits between Hero and Start Exploring as required by the PRD. At **320px**, content stacks with title, short copy, then CTA; at **375px**, keep a single compact band unless media needs its own row; at **390px**, same hierarchy with a modest optional image; at **430px**, allow a small side-by-side image/text composition only if text remains readable. At **1440px**, use a restrained full-width strip/panel, visually subordinate to the Hero.

**Hierarchy:** approved campaign title; short supporting text; optional media; one CTA. No invented discounts, urgency, scarcity, or product eligibility.

**Media/type/CTA:** **HOME V2 LOCAL DESIGN DECISION:** if media exists, use a shallow crop (approximately 3:1 desktop, 2:1 mobile); exact crop follows the supplied asset. Typography follows the same Home hierarchy. CTA only points to an approved real route or validated campaign destination.

**Interaction/motion:** Normal link states only; optional quick opacity/translate reveal. No countdown or animated urgency.

**Reduced motion:** Same panel appears in final static state.

**Edge cases:** Inactive, future, expired, incomplete, or destination-invalid campaign means the entire panel is absent with no gap. Missing optional copy/media removes that element and rebalances the panel. Scheduling/time-zone and destination validation are not defined in this design phase.

### 4. Start Exploring

**Purpose:** Make “browse the full catalogue” distinct from “browse curated collections.”

**1440px:** Place a compact section label and short explanatory line above two equal-width panels. The Shop panel uses an off-white treatment with a product/eyewear image; the Collections panel uses Sparkland blue and a lifestyle image. These are navigation panels, not product cards.

**Mobile:** At **320px**, stack two full-width panels, with each title and one short sentence readable at a glance. At **375px**, preserve stacked order and allow slightly wider copy. At **390px**, match the reference’s two distinct horizontal-feeling panels stacked vertically. At **430px**, use the same stack; do not force two columns that make labels or tap areas cramped.

**Hierarchy:** section heading; Shop All Frames panel; Explore Collections panel. Each panel has a large label, short explanation, and directional affordance.

**Media:** **HOME V2 LOCAL DESIGN DECISION:** desktop panel ratio near 2.2:1; mobile near 3:1. The product panel crop emphasizes eyewear; the collection panel keeps the person/collection image visible. Text/image layering must preserve contrast.

**Typography/CTA:** Uppercase panel labels as in the reference; supporting copy is smaller but comfortably readable. Entire panel may be a link, with a clear focus outline. Destinations are `/shop` and `/collections`.

**Motion/reduced motion:** Small arrow or image response on hover/focus; optional short opacity/translate reveal. Reduced motion keeps panels static and fully visible.

**Edge cases:** Missing image falls back to the panel’s color and text. Long labels wrap without clipping. Each link remains distinguishable without color alone.

### 5. Featured Frames

**Purpose:** Offer a curated first look without recreating the Shop catalogue.

**1440px:** Follow the reference’s asymmetric composition: one large primary frame card occupying about three-fifths of the row, with up to two smaller supporting frames stacked in the remaining area. The primary card has a product image and concise name/price/details; supporting cards remain visually secondary. No filters, pagination, or repeated catalog grid.

**Mobile:** At **320px**, place the primary item first as a wide card and the supporting items below in two columns only if each card remains readable; otherwise stack them. At **375px**, use primary-first then two supporting cards side-by-side. At **390px**, match the reference: dominant Axis-style primary card followed by two smaller supporting picks. At **430px**, keep the same hierarchy and allow larger image/copy areas. A user-controlled horizontal treatment is not the default; no auto-carousel.

**Hierarchy:** section title and short curation note; primary product; up to two supporting products. Names, current prices, status, media, and canonical PDP paths come from the product domain. The names/prices shown in the reference are visual examples, not approved inventory or copy.

**Media:** **HOME V2 LOCAL DESIGN DECISION:** desktop primary image area around 1.7:1, supporting cards around 2.2:1; mobile primary around 1.8:1 and supporting cards near 1.25:1. Crop uses contain or approved product-specific positioning so frames are not cut off. Reserve dimensions and use responsive derivatives.

**Typography/CTA:** Product name and current price are clear but subordinate to the primary image. A product card links to its PDP; do not add a separate CTA to every card if the whole card is already actionable. CTA text may use the reference pattern, subject to content approval.

**Motion/reduced motion:** Small hover/focus image or arrow response only; no automatic movement. Reduced motion is static.

**Edge cases:** Exclude unavailable, unpublished, deleted, or invalid products. If primary selection is unavailable, promote the next valid approved selection; if none exist, omit the whole section. If only one or two valid items exist, reflow without empty placeholders. No broken image or stale price.

### 6. Featured Collection

**Purpose:** Present one collection as an editorial moment and link to its real detail page.

**1440px:** Use a broad two-part composition, approximately 55% editorial image and 45% text/content. The collection identity, brief approved story, and CTA sit together; the photo should feel immersive, not like a mini collection catalogue.

**Mobile:** At **320px** and **375px**, stack **Media → Collection identity → Short story → CTA** for readability. At **390px** and **430px**, use a compact image/text split closer to the approved mobile reference where space allows. Keep the copy readable, CTA usable, image large enough to retain its subject, and the full section within the viewport. If those constraints fail at a particular content length, stack the content rather than clipping or shrinking it. This responsive interpretation is approved for Home V2.

**Hierarchy:** editorial image; selected collection name; short approved description; one Explore Collection CTA to `/collections/{slug}`. Product listings do not appear here.

**Media:** **HOME V2 LOCAL DESIGN DECISION:** desktop media ratio about 1.5:1; mobile about 1.65:1. `cover` crop keeps the approved subject/collection focal point visible. If the collection has no dedicated editorial image, a valid approved image may be used; product media substitution is not assumed.

**Typography/CTA:** Collection name uses a strong two-line display hierarchy where needed; body copy remains short. Blue CTA is dominant within this section.

**Motion/reduced motion:** Subtle image reveal or slight scale settle, never required to read. Reduced motion shows the final image and copy immediately.

**Edge cases:** Inactive/deleted collection means omit the section entirely. Missing optional story copy removes that line. Missing media uses a neutral fallback only if the collection remains meaningful; otherwise omit the section. Invalid link means no CTA and requires content review.

### 7. Brand Story / Editorial Brand Moment

**Purpose:** Communicate one approved brand value in plain language and create the page’s emotional/editorial pause. This is one story section, not a separate “Why The Sparkland” value-card section or three-card grid.

**1440px:** Follow the reference’s asymmetric composition with **Brand statement / short copy | One editorial lifestyle image**. Keep the image broad and expressive, the text calm and readable, and the whitespace intentional. The reference’s exact balance guides implementation; do not add card borders or a second image.

**Mobile:** At **320px** and **375px**, use **Brand statement → Short supporting copy → One editorial image** in a single column. At **390px**, preserve this order and the reference’s concise story density. At **430px**, keep the same hierarchy while allowing a little more image width and text breathing room. Do not add a second supporting image.

**Hierarchy:** short approved brand statement; concise business-truth-approved supporting copy; one editorial image; optional approved destination only if it adds a real route.

**Media:** Exactly one editorial lifestyle image is required by this composition. **HOME V2 LOCAL DESIGN DECISION:** target an approximately 1.9:1 desktop crop and 1.7:1 mobile crop, refined against the actual approved asset. Reserve dimensions and select a focal point that works at all supported widths. No second image unless a later Owner-approved reference explicitly adds one. Alt text is factual and useful.

**Typography/CTA:** Use the existing approved Sparkland headline/display treatment for the statement and Manrope for body copy. No CTA is required; any optional destination must be a real, approved route.

**Motion/reduced motion:** A restrained text/image opacity or translate reveal may be considered later; limited parallax is not required. Reduced motion removes movement and shows the complete statement, copy, and image immediately.

**Edge cases:** If no business-truth-approved copy exists, omit the copy rather than invent a claim. If the image is missing or fails, retain the statement and copy with a neutral fallback and no empty image frame. JavaScript failure must not hide the story. Never substitute a second image to fill the layout.

### 8. Commerce Confidence

**Purpose:** Reduce purchase hesitation with concise, accurate information about the real buying journey.

**1440px:** Use a quiet row of three evenly spaced information items with simple line icons, short labels, and one short factual explanation. The reference places delivery, payment/COD, and exchanges as three columns.

**Mobile:** At **320px**, stack rows with icon, label, and one-line/short-wrap copy; avoid tiny type. At **375px**, retain the same stacked order. At **390px**, follow the reference’s compact three-row treatment. At **430px**, keep rows stacked until a two-column arrangement still preserves legibility; no forced miniature three-column layout.

**Hierarchy:** delivery area/fee only if approved; payment method currently supported; exchanges only if an approved current policy exists. Backend currently supports guest COD checkout and a Morocco shipping rate, but copy such as “fast and reliable,” “anywhere in Morocco,” “pay online securely,” and “easy exchanges” is not approved by this design spec. In particular, do not imply online payment or an exchange policy without verified business rules.

**Media/type/CTA:** Use small simple icons, not photos. Short bold label plus readable sentence. Optional details links require real routes.

**Motion/reduced motion:** Prefer no motion. If revealed, use only a brief opacity change; reduced motion is static.

**Edge cases:** Hide any item whose underlying policy cannot be verified. Reflow remaining items without an empty column. Avoid statements dependent on location, speed, or guarantee unless verified.

### 9. Final CTA

**Purpose:** Give the visitor a clear next action after discovery and reassurance.

**1440px:** Use the full-width Sparkland-blue closing panel shown in the reference. Place a short headline and supporting line on the left, with one high-contrast light CTA aligned to the right. Keep content vertically centered and the panel visually distinct from the white footer.

**Mobile:** At **320px**, stack heading, brief supporting line, then a full-width or nearly full-width button. At **375px**, preserve that order and a comfortable tap area. At **390px**, match the reference’s blue block with centered/left-aligned heading and a clear light CTA. At **430px**, retain the mobile stack and increase side padding slightly.

**Hierarchy:** short headline (reference concept: “Find Your Next Frame”); optional supporting copy; one Shop CTA. Final copy remains pending approval.

**Media/type/CTA:** No image is required; the blue field is the closing visual. Use high-contrast readable text. CTA routes to `/shop`.

**Motion/reduced motion:** A short opacity/translate reveal may be used, but must not delay interaction. Reduced motion shows the final panel immediately.

**Edge cases:** Missing supporting copy removes its line. CTA is never rendered without a valid destination. Long text wraps without forcing horizontal scroll.

### 10. Footer

**Purpose:** Close the page and provide access to real site destinations and approved utility/legal information.

**1440px:** Follow the reference’s compact white footer row: brand mark at left, available navigation links centered, and only working utility controls at right.

**Mobile:** At **320px**, stack the logo and link groups or wrap them onto rows without overflow. At **375px**, keep generous link spacing and at least a 44px interaction area. At **390px**, preserve the compact close to the blue CTA. At **430px**, allow a wider wrapped row only if labels remain comfortably tappable.

**Hierarchy:** brand home; Shop; Collections; approved legal/utility destinations. Do not invent social, About, Journal, or legal routes. About/Story remains unavailable in the current route set.

**Media/type/CTA:** Shared logo asset; compact Manrope navigation. Footer links are secondary to the page CTA.

**Motion/reduced motion:** None required; focus indicators remain visible.

**Edge cases:** Long legal labels wrap; missing optional links are omitted. Footer must remain usable without JavaScript.

## D. Responsive rules

- **Acceptance widths:** 390px and 1440px are primary design comparisons; 320px, 375px, and 430px are required regression widths.
- **No horizontal overflow:** Every section, image, and control stays within the viewport. Text uses `min-width: 0`, natural wrapping, and no fixed-width content that exceeds 320px.
- **Intentional mobile composition:** Mobile sections stack or change order as specified; do not simply scale down the desktop split. Keep the 320–430px layouts structurally consistent unless a section calls out a reviewed exception.
- **Touch:** Interactive targets should be at least 44px high/wide where practical. CTA buttons span the available mobile content width when the reference shows a strong mobile action.
- **Text:** Avoid forced single-line headings. Limit display copy to the approved short copy; allow 2–3 lines at narrow widths. Do not use line clamping that hides required information.
- **Images:** Reserve aspect ratio before load. Use responsive source selection. `cover` is for lifestyle/editorial imagery with a tested focal point; product frames use `contain` or a product-specific safe crop. Do not use text baked into imagery for essential content.
- **Spacing transitions:** **HOME V2 LOCAL DESIGN DECISION:** keep one mobile gutter rhythm with modest increases at 375/390/430. The Home V2 transition from mobile to split compositions must be determined from the approved Home V2 reference and validated during static visual QA. An existing project breakpoint may be reused only if it produces the approved Home composition; it is not authoritative for Home V2 layout. Exact spacing values must also be tested against the reference and are not global tokens.
- **Tablet:** Between mobile and 1440px, retain mobile hierarchy until there is enough width for a split; do not introduce a compressed three-column composition.
- **Failures:** Media failure keeps text and CTA usable. Missing optional sections disappear without reserved gaps. JavaScript failure cannot make core page content unavailable.

## E. Motion intent map

Motion is enhancement only. Do not select a new library or set exact timings in this phase; exact timings are deferred by the PRD.

| Area | Future intent | Must not do |
|---|---|---|
| Navigation | Existing menu open/close behavior; subtle hover/focus response | Hide nav until animation completes |
| Hero | Short opacity/translate text reveal; very small media settle | Frame sequence, scroll movie, long pinned scene |
| Promo | Simple appearance when active | Countdown, urgency pulse, layout gap when inactive |
| Start Exploring | Small arrow/image hover response; restrained section reveal | Auto-advance or make card meaning depend on movement |
| Featured Frames | Light hover/focus response on image/arrow | Auto-carousel or moving product rail by default |
| Featured Collection | Gentle image reveal or limited scale | Continuous parallax or scroll-scrub scene |
| Brand Story | Controlled text/image reveal; optional very limited parallax | Large pinned sequence or reveal required to read copy |
| Commerce Confidence | Prefer none; at most a simple opacity reveal | Animate factual content away or delay it |
| Final CTA | Brief reveal only | CTA disabled until motion completes |
| Footer | None | Any motion that delays navigation |

## F. Reduced-motion map

With `prefers-reduced-motion: reduce`, show all Home content and destinations in their final layout immediately. Remove entrance transforms, scale settling, parallax, stagger, hover scale, and smooth-scroll requirements. A user must not need to scroll or wait for animation to reveal essential content. Navigation remains operable with the same keyboard/focus behavior. Product and collection selection does not move automatically in any mode.

## G. Home V2 local design decisions

These are Home-specific proposals, not global Sparkland tokens:

1. **HOME V2 LOCAL DESIGN DECISION:** Use a centered desktop content width near 1360px and fluid mobile gutters. Confirm actual spacing values against 390px and 1440px reference comparison.
2. **HOME V2 LOCAL DESIGN DECISION:** Approximate the reference image ratios listed per section; exact crops are selected only after actual approved media is available.
3. **HOME V2 LOCAL DESIGN DECISION:** Use a persistent mobile single-column flow from 320px through 430px except the compact Featured Collection split at 390px/430px and the two supporting Featured Frames, which may form a two-item row when each remains readable.
4. **HOME V2 LOCAL DESIGN DECISION:** The Brand Story / Editorial Brand Moment is one section with one editorial image and one approved value statement; no separate value-card section or second supporting image.
5. **HOME V2 LOCAL DESIGN DECISION:** No separate Deeper Navigation block; keep real destinations in shared navigation and Footer.
6. **HOME V2 LOCAL DESIGN DECISION:** Promo is fully absent when inactive or invalid and occupies no layout space.
7. **HOME V2 LOCAL DESIGN DECISION:** Minimum interactive target is approximately 44px; exact button height, border radius, section gaps, font sizes, and motion timings are not promoted to global tokens in this spec.

Colors use verified existing Sparkland tokens, including Sparkland Blue `#0057C8`; typography uses the existing approved headline/display treatment and Manrope body/UI roles. The reference controls placement and balance of these existing colors and styles. Its illustrative palette annotation does not establish or replace global brand tokens.

## H. Reference deviations

| Proposed deviation | Reason | UX/design justification | Approval |
|---|---|---|---|
| About/Journal/Search are not presented as active destinations unless implemented/approved | The reference depicts these, but current routes/search behavior do not provide all of them | Prevents dead or misleading controls; keeps shared navigation boundary | **OWNER REVIEW REQUIRED** if these destinations are to be added |
| Reference sample copy, product names/prices, delivery wording, payment wording, and exchange claims are not treated as final | PRD defers final copy and requires verified business truth | Prevents inaccurate pricing, unsupported policy, or marketing claims | Business/content verification required before implementation; no copy is approved by this spec |

No other intentional composition deviations are proposed. If implementation evidence requires a material crop, section-order, or density change, return it for Owner review rather than silently changing the reference.

## I. Open design decisions

1. **OWNER REVIEW REQUIRED:** Confirm whether About/Story is approved and whether a real route will exist before any active About link is shown.
2. **OWNER REVIEW REQUIRED:** Confirm search destination/functionality; the reference depicts a search control, while the current application has no usable search route in the inspected route set.
3. Approve final Hero, Brand Story, Promo, CTA, and Commerce Confidence copy. All reference text is illustrative until approved.
4. Verify delivery coverage/wording, current shipping amount display, COD wording, and whether an exchange policy exists. Do not use “fast,” “anywhere,” “secure online payment,” or “easy exchanges” without business verification.
5. Select actual featured products and collection only from currently public/valid domain data; reference names and prices are not binding content.
6. Provide approved Home editorial assets and focal-point/crop guidance for desktop and mobile.
7. Confirm footer utility/legal destinations and whether a shared Footer component should be introduced; none was found in the discovered shared component set.
8. Confirm exact image ratios, container/gutter values, breakpoints, type sizes, CTA geometry, and motion timings during static visual QA; these remain local proposals pending acceptance.

## Review gate

This Design Spec is approved for Home V2 implementation within its defined scope. Approval does not finalize copy, Admin behavior, campaign policy, architecture, or global Design System changes. Home V2 remains a Candidate and is not approved for merge. Items marked OWNER REVIEW REQUIRED retain their stated review gate; implementation must not assume unresolved answers.
