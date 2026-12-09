# THE SPARKLAND — HOME V2
## Product Requirements Document

**Feature:** Home V2  
**Workflow Version:** V2.2 Candidate  
**Document Status:** APPROVED FOR IMPLEMENTATION — OWNER / PROJECT MANAGER APPROVED; MERGE APPROVAL REMAINS SEPARATE
**Risk Level:** L3 — High Impact  
**Baseline:** Current canonical `main`  
**Owner Approval Status:** Approved for implementation
**Project Manager Review Status:** Approved for implementation
**Design Approval Status:** Approved — Home V2 Design Spec
**Architecture Applicability Status:** Approved through Home V2 Technical Spec
**Security Applicability:** Required for Admin/Campaign content paths  
**Security Applicability Status:** Home V2 public-page applicability approved; future Admin/Campaign paths remain separate
**Performance Review Status:** Applicability approved; implementation measurement and validation remain required
**Independent Review Required:** Yes  
**Independent Review Status:** Pending final implementation review
**Deferred Items:** Exact final copy, final Admin data model, exact motion timings  
**Deferred Triggers:** Final content/media approval / later Admin planning / Home motion phase
**Last Updated:** December 2026

---

# 1. Feature Summary

Home V2 will replace the current cinematic frame-sequence homepage with a lighter, clearer, mobile-first editorial commerce homepage for The Sparkland.

The new Home must:

- explain what The Sparkland is quickly;
- guide new users toward Shop and Collections;
- showcase a small curated product selection without recreating the Shop catalogue;
- highlight one featured Collection;
- communicate the brand’s visual identity and value;
- give the user confidence around delivery, payment and checkout;
- support optional promotional campaigns controlled by Admin;
- remain visually editorial and premium without depending on large image-sequence animations;
- perform reliably on real production networks and devices.

Home V2 is a **brand discovery and guided commerce page**.

It is not a second Shop page.

---

# 2. Authoritative Design Boundary

The approved Home V2 visual reference is the authoritative source for:

- homepage composition;
- section hierarchy;
- visual balance;
- responsive intent;
- editorial tone;
- content density;
- navigation hierarchy.

The existing `/shop` page is **NOT a homepage layout reference**.

Shop may inform shared Sparkland brand language such as:

- brand colours;
- typography;
- logo treatment;
- CTA language;
- general photography direction;
- established reusable components where appropriate.

Home V2 must NOT copy from Shop:

- product-grid architecture;
- filters;
- pagination;
- Shop hero composition;
- catalogue rhythm;
- collection merchandising layout;
- Shop-specific section structure.

---

# 3. Product Goal

A user arriving at The Sparkland for the first time should understand within seconds:

1. what the brand sells;
2. what kind of brand The Sparkland is;
3. where to begin;
4. what products or collections are currently worth exploring;
5. how to continue toward purchase.

The Home must reduce ambiguity while preserving an editorial fashion identity.

---

# 4. Primary User Journey

The intended journey is:

**Brand understanding → Direction → Product discovery → Collection discovery → Brand affinity → Purchase confidence → Conversion**

The page should answer these user questions in sequence:

| User question | Homepage answer |
|---|---|
| What is this? | Brand Hero |
| Where should I start? | Start Exploring |
| What frames should I look at first? | Featured Frames |
| How are products curated? | Featured Collection |
| What does this brand stand for? | Editorial Brand Moment / approved value messaging |
| Can I trust the buying process? | Commerce Confidence |
| What should I do now? | Final CTA |

---

# 5. Homepage Information Architecture

## 00 — Navigation

Purpose:

Provide immediate orientation and access to established primary destinations.

Expected destinations include only routes that actually exist or are explicitly approved.

Primary navigation remains a shared site component and must not be redesigned only for Home unless required by the approved Design Spec.

---

# 6. Section 01 — Brand Hero

## Purpose

The Hero introduces The Sparkland before asking the user to browse deeply.

It should communicate:

- brand identity;
- eyewear category;
- editorial positioning;
- one obvious primary action.

## Content

Admin-manageable:

- hero media;
- headline;
- supporting copy;
- CTA label;
- CTA destination;
- media alt text.

## UX Rules

- One dominant CTA.
- No product cards inside Hero.
- No filters.
- No catalogue UI.
- The Hero must remain understandable without animation.
- The primary LCP asset must be discoverable and appropriately prioritised.

## Motion Direction

Allowed:

- subtle media scale settle;
- opacity/translate text reveal;
- very light parallax where justified.

Not allowed:

- frame-sequence animation;
- scroll-controlled movie playback;
- hundreds of image frames;
- long pinned storytelling scenes;
- motion required to understand the content.

---

# 7. Optional Promotional Campaign Panel

## Purpose

Allow the brand to communicate temporary commercial campaigns without redesigning or redeploying the homepage.

Examples may include:

- seasonal offers;
- selected-frame promotions;
- limited drops;
- campaign announcements.

No promotional claim may be invented or displayed unless it is supported by real business rules.

## Behaviour

The panel is optional.

When no valid active campaign exists:

**the panel is completely absent and leaves no empty spacing.**

When active:

**Hero → Promo Campaign Panel → Start Exploring**

## Admin Controls

Admin may control:

- active/inactive status;
- campaign title;
- short supporting copy;
- media;
- CTA label;
- CTA destination;
- start date/time;
- end date/time;
- approved visual theme preset.

Admin may NOT control:

- arbitrary CSS;
- fonts;
- layout structure;
- animation timing;
- arbitrary colours outside approved presets.

## Scheduling

Before start date → hidden  
During valid campaign window → visible  
After end date → hidden automatically

---

# 8. Section 02 — Start Exploring

## Purpose

Help a new visitor understand the difference between the two primary discovery paths:

### Shop All Frames

For users who want to browse the complete available catalogue.

### Explore Collections

For users who want curated product groupings and editorial collections.

## UX Requirement

These two choices must be visually distinct and understandable without prior knowledge of The Sparkland information architecture.

This section is navigation, not product merchandising.

---

# 9. Section 03 — Featured Frames

## Purpose

Introduce a small curated selection of products without recreating `/shop`.

## Product Model

Target:

- one primary featured frame;
- up to two supporting frames.

The exact number may be adjusted in Design Spec if responsive constraints justify it.

## Data Rules

Admin selects products.

Authoritative product data such as:

- product name;
- current price;
- product status;
- canonical PDP route;

must come from the existing product domain rather than duplicated manually in homepage content.

## UX Rules

- No filters.
- No pagination.
- No catalogue-style large product grid.
- Each product must have a clear path to its PDP.
- Unavailable or invalid products must not create broken homepage cards.

## Mobile

The section may use a user-controlled horizontal treatment if Design Spec approves it.

No forced auto-carousel.

---

# 10. Section 04 — Featured Collection

## Purpose

Show one curated collection as an editorial moment and provide a clear path into Collection Detail.

## Content

Expected:

- selected Collection;
- editorial media;
- collection name;
- short supporting story/copy;
- CTA.

Where possible, canonical collection data should come from the existing Collection domain.

## UX

Desktop should feel immersive and editorial rather than like another product grid.

Mobile should preserve hierarchy:

**Media → Collection identity → short story → CTA**

---

# 11. Section 05 — Brand Value / “Why The Sparkland”

## Purpose

Explain why the user should consider The Sparkland rather than only showing attractive imagery.

Potential themes may include:

- everyday usability;
- focused curation;
- simple buying journey.

These are conceptual placeholders only.

## Critical Requirement

Final value statements must be based on verified business/product truth.

The implementation must NOT invent:

- quality guarantees;
- shipping claims;
- exchange policies;
- popularity claims;
- manufacturing claims;
- customer numbers;
- product-material claims.

This section may be renamed or adjusted during Design Spec if the same UX goal is achieved more naturally through the approved brand story.

---

# 12. Section 06 — Editorial Brand Moment

## Purpose

Temporarily step away from direct commerce and strengthen The Sparkland identity.

This section should create an emotional/editorial pause within the shopping journey.

## Content

Admin-manageable:

- editorial image;
- headline;
- supporting copy;
- optional approved destination.

## UX

The visual composition should be more expressive than Commerce Confidence or navigation sections.

It should NOT become another Product or Collection card.

## Motion

Allowed:

- subtle image reveal;
- text reveal;
- limited parallax.

Motion remains optional enhancement, not a functional dependency.

---

# 13. Section 07 — Deeper Navigation

## Purpose

Give users who are now familiar with the brand a structured way to continue deeper into the site.

Potential destinations:

- Shop;
- Collections;
- About / Story if and when the route exists and is approved.

No destination may be shown as an active link if the route does not exist.

Avoid duplicating Start Exploring without adding meaningful navigation value.

Final Design Spec may merge or simplify this section if it becomes redundant.

---

# 14. Section 08 — Commerce Confidence

## Purpose

Reduce purchase hesitation before the final CTA.

Potential topics:

- delivery;
- payment;
- checkout;
- exchanges, only if real policy exists.

## Critical Rule

Everything displayed must reflect actual current Sparkland commerce behaviour.

Example:

If Cash on Delivery is the currently approved payment method, the homepage may accurately explain that.

It must not advertise payment methods or policies that do not exist.

## Visual Behaviour

This section should be quiet, compact and highly readable.

Clarity has priority over animation.

---

# 15. Section 09 — Final CTA

## Purpose

Convert the user after the homepage has explained the brand, products and purchase journey.

Expected pattern:

**Find Your Next Frame**

with a strong primary Shop CTA.

Sparkland blue may be used as a strong closing visual treatment according to the approved reference.

The final CTA must lead to a real destination.

---

# 16. Footer

Use the shared Sparkland footer architecture where appropriate.

Footer must provide clear access to the real available primary destinations and required utility/legal content.

Home V2 should not introduce fake or placeholder social/navigation destinations.

---

# 17. Admin Content Model

Home V2 requires a structured content-management model.

The Admin manages content.

The Design System manages presentation.

Admin should be able to manage:

| Homepage area | Admin control |
|---|---|
| Hero | media, copy, CTA |
| Promo | campaign, dates, media, CTA, status |
| Start Exploring | approved media/content |
| Featured Frames | selected products |
| Featured Collection | selected collection + editorial content |
| Brand Value | approved content |
| Editorial Moment | media, copy, optional link |
| Commerce Confidence | verified business messaging |
| Final CTA | copy + destination |

Admin must NOT have unrestricted control over:

- arbitrary section ordering;
- CSS;
- fonts;
- spacing;
- animation values;
- arbitrary colours;
- custom HTML;
- arbitrary page-builder blocks.

This feature does NOT require a general-purpose page builder.

---

# 18. Media Requirements

Homepage editorial media must not be permanently hard-coded as the only available content where Admin control is required.

The implementation should reuse the existing Sparkland media architecture where technically appropriate.

Requirements include:

- validated media input;
- predictable aspect-ratio behaviour;
- responsive image delivery;
- dimensions reserved to prevent CLS;
- useful alt text;
- safe fallback behaviour;
- no duplicate media pipeline without justification.

Exact media architecture must be determined after Repository Discovery.

---

# 19. Motion Principles

Home V2 should feel alive but not depend on cinematic frame sequences.

Preferred motion primitives:

- transform;
- opacity;
- subtle reveal;
- very limited parallax;
- controlled stagger;
- lightweight hover response;
- existing page/view transition capabilities where appropriate.

Avoid:

- 80-frame sequences;
- large PNG animation timelines;
- heavy canvas rendering;
- excessive pinned scroll sections;
- auto-playing product carousels;
- motion that delays access to content.

`prefers-reduced-motion` must be respected.

With reduced motion enabled, all core content and navigation must remain complete and immediately usable.

---

# 20. Performance Requirements

The previous frame-sequence architecture must not be recreated.

Home V2 should aim for the project performance targets:

- LCP ≤ 2.5s;
- INP ≤ 200ms;
- CLS ≤ 0.1.

These are project targets, not claims of current production measurements.

Above-the-fold loading should prioritise only what is necessary for:

- Navigation;
- Hero content;
- primary Hero media;
- critical application assets.

Below-the-fold editorial/product media should use justified lazy/near-viewport loading.

All 6 Performance domains and all 31 standards must receive applicability review.

Only relevant techniques are implemented.

`RETROACTIVE LOCAL PERFORMANCE REMEDIATION COMPLETE` remains the official status; Home V2 is evaluated as a new feature.

---

# 21. Responsive Requirements

Home V2 is mobile-first.

Required visual QA widths:

- 320px;
- 375px;
- 390px;
- 430px;
- 1440px desktop.

Mobile is not merely a compressed desktop composition.

Each section must have an intentional mobile hierarchy.

No horizontal overflow is accepted at supported widths.

---

# 22. Accessibility Requirements

Home V2 must include:

- meaningful heading hierarchy;
- semantic links and buttons;
- visible keyboard focus;
- appropriate touch targets;
- useful image alt text;
- readable text contrast;
- keyboard-accessible navigation;
- reduced-motion support;
- no important information available only through animation or image text.

---

# 23. Security Requirements

Security review applies primarily to Admin-editable content and campaign management.

Review must include:

- Admin authentication;
- authorization;
- server-side validation;
- media upload validation;
- safe output rendering;
- CSRF;
- XSS protection;
- safe link/destination validation;
- campaign scheduling validation;
- ownership/permissions where applicable;
- rate/abuse considerations where applicable;
- secrets/environment handling.

Home V2 must not introduce payment-data handling.

Existing payment boundaries remain unchanged.

---

# 24. Backend / Architecture Discovery Requirement

No final homepage database schema is approved in this PRD.

Before Technical Spec, Codex must inspect:

- current Admin architecture;
- Products;
- Collections;
- Media pipeline;
- existing Settings/content patterns;
- authorization;
- current Homepage implementation;
- Laravel/Inertia data flow.

Codex must prefer reuse of existing architecture over creating parallel systems.

Do NOT introduce:

- general page-builder infrastructure;
- unnecessary CMS framework;
- microservices;
- new major dependencies;

without evidence and explicit approval.

---

# 25. Required Edge Cases

The implementation must define safe behaviour for at least:

- missing Hero media;
- missing optional copy;
- unavailable featured product;
- deleted featured product;
- unavailable/deleted featured collection;
- expired Promo campaign;
- future scheduled Promo campaign;
- invalid Promo destination;
- media load failure;
- JavaScript failure;
- reduced-motion environment;
- empty optional section data.

The user must never see broken cards, invalid CTAs or accidental empty layout gaps.

---

# 26. Functional Acceptance Criteria

Home V2 is functionally acceptable when:

1. Hero clearly renders approved content and destination.
2. Shop and Collections discovery paths are distinct.
3. Featured products use real product data and valid PDP links.
4. Featured Collection uses a real Collection and valid route.
5. Optional campaign appears only during valid active conditions.
6. Expired/inactive campaign disappears without leaving layout gaps.
7. Admin can change approved homepage content without code changes.
8. Admin cannot arbitrarily redesign the page.
9. No existing Shop, Collections, PDP, Cart or Checkout behaviour is broken.
10. All supported mobile widths render without horizontal overflow.
11. Reduced-motion mode remains fully usable.
12. No new frame-sequence cinematic system is introduced.

---

# 27. Visual Acceptance Criteria

Implementation must be compared directly against the approved Home V2 reference.

Required primary comparison widths:

- 390px;
- 1440px.

Then regression verification at:

- 320px;
- 375px;
- 430px.

The reference controls homepage composition.

The existing Shop page does not.

Material visual deviations require Project Manager review and Owner approval.

---

# 28. Implementation Sequence

Home V2 must be delivered in this order:

### Phase 1 — Repository Discovery
Inspect existing architecture and produce evidence.

### Phase 2 — Design Spec
Translate the approved reference into exact responsive layout, component and motion rules.

### Phase 3 — Technical Spec
Define backend/admin/media architecture based on real repository evidence.

### Phase 4 — Performance & Security Applicability
Review 6/6 Performance domains, 31/31 standards and relevant Security concerns.

### Phase 5 — Static Responsive UI
Build the approved layout first without complex motion.

### Phase 6 — Visual QA
Compare static implementation with approved reference.

### Phase 7 — Motion Layer
Add only approved lightweight motion.

### Phase 8 — Admin Controls
Implement structured content management.

### Phase 9 — Promo Campaign
Implement optional scheduling and visibility rules.

### Phase 10 — Full Validation
Tests, browser QA, visual QA, accessibility, performance and regression checks.

### Phase 11 — Independent Review
Project Manager reviews evidence and implementation.

### Phase 12 — Owner Acceptance
Final visual/functional approval before Git promotion.

---

# 29. Out of Scope

Home V2 does NOT currently include:

- redesigning Shop;
- redesigning Collections;
- redesigning PDP;
- redesigning Checkout;
- general-purpose page builder;
- arbitrary drag-and-drop layout;
- new payment provider;
- unverified marketing claims;
- full Journal feature unless separately approved;
- full About/Story feature unless separately approved;
- production analytics/RUM implementation unless separately scoped;
- return of the old frame-sequence cinematic architecture.

---

# 30. Open Decisions Before Implementation

The following remain intentionally unresolved:

| Decision | Resolution stage |
|---|---|
| Final Hero copy | Design/Content approval |
| Exact Brand Value copy | Business truth review |
| Exact Commerce Confidence wording | Business rules verification |
| About/Story destination availability | Repository/Roadmap review |
| Exact Admin data model | Repository Discovery + Technical Spec |
| Exact animation timings/easing | Design Spec |
| Promo visual presets | Design Spec |
| Media upload/derivative implementation | Repository Discovery |
| Whether Deeper Navigation remains separate | Design Spec UX review |

Codex must not silently resolve material open decisions.

---

# 31. Definition of Done

Home V2 is complete only when:

- approved visual reference is respected;
- responsive behaviour is verified;
- Shop is not duplicated;
- Admin content controls work;
- optional Promo campaigns work safely;
- product/collection links use real data;
- motion is lightweight and accessible;
- performance applicability is documented;
- security applicability is documented;
- browser/E2E regression passes;
- visual QA passes;
- existing commerce flows remain intact;
- Project Manager review passes;
- Project Owner explicitly approves the final implementation.

Until then:

**HOME V2 IS NOT APPROVED FOR MERGE.**