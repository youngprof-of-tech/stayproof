# Authentication UI and brand refinement report

## Issues found

The initial experience placed a wide headline and narrow form at the left of a mostly empty canvas. Inline colors and one-off controls made the visual system hard to reuse. The placeholder lettermark, unstyled password field and oversized product cards weakened brand clarity. Registration shared the same sparse hierarchy and lacked password visibility controls.

## Changes

- Added an original doorway, protection and verification logo system under `public/brand`, plus `public/favicon.svg`.
- Introduced reusable tokens, controls, focus treatment, responsive rules and reduced-motion support in `apps/web/styles.css`.
- Centered a balanced apartment illustration and authentication card within a 1180px composition.
- Added labeled icon inputs, password visibility, loading feedback, inline error announcement and seamless sign-in/registration switching.
- Refined the authenticated organization workspace without changing its API calls or authorization behavior.
- Reworked Verify and Guard Lite into compact product modules with accurate hardware-validation language.
- Added locally bundled Lucide icons. No external fonts, photography or runtime image dependencies were introduced.

## Assets

- `public/brand/stayproof-logo-light.svg`
- `public/brand/stayproof-logo-dark.svg`
- `public/brand/stayproof-mark.svg`
- `public/brand/stayproof-mark-dark.svg`
- `public/favicon.svg`
- `public/brand/stayproof-logo-light.png`
- `public/brand/stayproof-app-icon.png`

## QA record

- Formatting, TypeScript, ESLint, the three Phase 1 tests, the Vite production build and the Worker dry-run build passed.
- The existing database-backed Phase 2 smoke test passed registration, sign-in, session persistence, duplicate and invalid credentials, organization creation, Owner membership, tenant isolation and logout against local Worker/D1.
- Browser automation verified the sign-in form, registration transition, password visibility control, navigation targets and absence of horizontal overflow at 360, 390, 430, 768, 1024 and 1440px.
- The favicon and brand SVGs returned HTTP 200 from the local Worker.
- Final screenshots are `docs/qa/auth-desktop-1440x900.png` and `docs/qa/auth-mobile-390x844.png`.

The illustration and status labels are original, explicitly illustrative UI. No customer activity is represented. No backend contracts, migrations or production resources changed. Email recovery remains absent because there is no configured recovery route. Browser QA used locally installed Chrome through Playwright Core because the session’s in-app browser control service was unavailable.
