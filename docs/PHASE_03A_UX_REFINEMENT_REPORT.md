# Phase 3A UX refinement report

## Outcome

The authenticated property experience now uses a reusable StayProof dashboard shell with a calm working canvas, desktop sidebar, tablet rail and mobile bottom navigation. The portfolio overview answers what the operator manages and what to do next using only authorized location, building and apartment totals. Property search, hierarchy breadcrumbs, focused forms and complete edit/archive interfaces reduce navigation and editing friction.

No inventory, cleaning, evidence, inspection, security-alert, billing or hardware feature was introduced.

The product documentation now explicitly treats the property manager as the primary daily user, field workers as task-focused mobile users and the future Owner Viewer as a separate read-only identity. The privileged administrative Owner remains unchanged. Maintenance accountability and activity-history patterns are scheduled rather than represented as implemented.

## Public design research

Only publicly accessible official material was reviewed. No private competitor screen was claimed or copied.

- Linear’s [UI refresh](https://linear.app/changelog/2026-03-12-ui-refresh), [design article](https://linear.app/now/behind-the-latest-design-refresh) and [method](https://linear.app/method/introduction) informed consistent headers, visually receding navigation, compact information density and a “simple first, then powerful” hierarchy.
- Guesty’s [multi-unit management](https://www.guesty.com/features/multi-units/) and [aparthotel management](https://www.guesty.com/solutions/aparthotels-property-management-software/) pages reinforced explicit building/unit grouping and maintaining context across portfolios.
- Breezeway’s [operations platform](https://www.breezeway.io/operations-platform) reinforced field clarity and putting property identity at the center of operational navigation. StayProof does not show readiness or task states because those records do not exist yet.
- Airbnb’s [hosting tools overview](https://www.airbnb.com/resources/hosting-homes/a/exploring-your-hosting-tools-738) reinforced a recognizable Listings-style destination and accurate property details. No customer-property photographs were invented.
- Stripe’s [Dashboard search documentation](https://docs.stripe.com/dashboard/search) and navigation changelog reinforced prominent search, stable navigation and quick access to recently relevant resources.

The resulting visual system is original and uses StayProof’s own palette, mark, typography and hierarchy.

## Design and HCI decisions

- The desktop sidebar is 248px and Midnight Teal. Supporting navigation recedes while the work canvas retains focus.
- Tablet uses a 78px icon rail. Mobile uses a 64px bottom navigation target to avoid squeezing content or causing horizontal scrolling.
- The primary page action is **Add location**. The small-operator fast path remains visible as **Add a single apartment**.
- Three compact summary cards show real location, building and apartment counts. No future statistics are displayed.
- Client-side search filters the authorized, bounded location page without introducing a decorative control.
- Breadcrumbs and explicit location/building labels favor recognition over recall.
- Forms remain progressively disclosed. Editing uses a focused dialog with Cancel, Save and Escape dismissal. Apartment placement remains locked because relocation is outside this phase.
- Loading skeletons, empty states, success notifications and error alerts expose system status.

## Screens and components

Completed screens and states include:

- authenticated portfolio overview
- empty and populated location portfolio
- location hierarchy with buildings, standalone apartments and shared areas
- apartment detail with rooms/zones
- create location, building, apartment, room and shared-area forms
- edit/archive location, building, apartment, room and shared-area forms
- responsive search, loading, success and failure states

Reusable patterns are documented in the [Design system](DESIGN_SYSTEM.md), with sources and synthesis in [Design reference research](DESIGN_REFERENCE_RESEARCH.md). Brand assets and tokens remain documented in [Brand guidelines](BRAND_GUIDELINES.md). `AGENTS.md` requires the same research, real-workflow, role-access, HCI, accessibility and visual-QA discipline for future user-facing phases.

## Browser QA

Playwright drove installed Chrome against the real local Worker and D1-backed authentication flow. It registered an isolated test user, created an organization, seeded one real location/building/apartment/room/shared-area hierarchy through authenticated APIs, then rendered and asserted the dashboard at 360, 390, 768, 1024 and 1440 pixels.

The suite verified no horizontal overflow, authorized totals, location navigation, location/building/apartment/room/shared-area edit entry points, dialog focus, Escape dismissal and mobile/desktop authentication. A legacy embedded-card width rule initially clipped the desktop sidebar. Rendered inspection identified it, and an authenticated-shell override corrected it before the final passing run.

Screenshots:

- [360px mobile dashboard](qa/phase3a-dashboard-360.png)
- [390px mobile dashboard](qa/phase3a-dashboard-390.png)
- [768px tablet dashboard](qa/phase3a-dashboard-768.png)
- [1024px dashboard](qa/phase3a-dashboard-1024.png)
- [1440px desktop dashboard](qa/phase3a-dashboard-1440.png)
- [Desktop edit dialog](qa/phase3a-edit-location-1440.png)
- [Corrected 360px account menu](qa/phase3a-mobile-account-menu-360.png)

## Accessibility findings

- Text and primary controls use the existing WCAG AA-oriented brand combinations.
- All primary controls retain at least 44px targets.
- Inputs have persistent labels. Icon-only edit/close controls have accessible names.
- Soft Lime focus is visible in the rendered dialog.
- Modal editing supports Escape, explicit Cancel and backdrop dismissal. Name receives initial focus.
- Status feedback uses `role="status"` or `role="alert"` with icons and text.
- Reduced-motion rules suppress transitions and skeleton animation for users requesting it.
- Responsive checks found no horizontal scrolling at the required widths.
- The mobile account menu has an independent bounded width and right alignment. Automated geometry checks confirm the full menu and Log out action remain inside a 360px viewport.

## Validation

- `npm run lint`
- `npm run typecheck`
- `npm test` with five portable tests
- `npm run test:phase3a` against local D1 and Worker
- `npm run test:ui` against installed Chrome at all required widths
- `npm run build`
- `npm run build:worker`
- `npm run format:check`
- `git diff --check`

Final command results are recorded after the final validation pass.

## Known limitations

- Search filters the current bounded page. Server-side multi-page search belongs in a separately approved scalability refinement.
- Apartment type/count editing remains unchanged because the existing generic edit contract supports display details and lifecycle state only.
- Archive safety cannot yet account for later inspections or inventory records because those domains do not exist.
- Browser automation used a local isolated account and mocked test data. No production deployment was performed.

There are no remaining blockers for review of this refinement. Phase 3B remains unstarted.
