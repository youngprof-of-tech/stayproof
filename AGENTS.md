# StayProof engineering instructions

Read the PRD, architecture, database, security, roadmap and latest phase report before editing. Read the focused domain document for the area being changed. Implement only the phase explicitly approved by the user. Product vision and future architecture are specifications, not implementation authorization.

Preserve applied migration history. Add backward-compatible, versioned migrations and test empty and upgraded databases. Keep application rules independent of Cloudflare, D1, R2, Better Auth, notification vendors and hardware providers. Stable application-generated IDs cross provider boundaries.

Every tenant operation must derive the organization from the authenticated session and validate membership server-side. Validate location assignments, job assignments and operation-specific permissions where applicable. Browser-supplied organization, location, unit, job and role values are untrusted. Deny cross-tenant and cross-location access in automated tests.

Do not duplicate permanent assets, fixtures or shared equipment for each inspection. Store observations and evidence separately from the record being observed. Preserve original private evidence and history. Corrections are attributable versions or events. Do not silently overwrite or hard-delete critical operational history.

Use Africa/Lagos for Nigerian property display time unless a location specifies another IANA timezone. Preserve trusted server receipt time separately from device-reported capture time. Never describe a device timestamp, photograph or audit event as proof of fault.

Routine work should stay simple. Apply independent review only to configured high-risk actions. Guard Lite must reuse Verify inventory records and must not claim verified theft detection before physical testing.

Never commit credentials or real customer data. Run the README validation commands and relevant security, migration and browser checks before reporting completion. Record commands actually executed and any unverified assumptions.

Every user-facing feature must review relevant, publicly accessible leading-product design references and record what informed the work without copying proprietary layouts or assets. Follow the StayProof design system, reuse existing components, and apply HCI and accessibility principles. Support desktop and mobile with meaningful empty, loading, success and error states. Perform rendered visual QA where tools permit. Never present fabricated information, future functionality as operational, or decorative controls that do nothing. These rules apply equally to inventory, cleaning, evidence, inspection and security interfaces.

Begin UX decisions with the real actor and task: manager operations, cleaner field work, technician field work or owner oversight. Preserve server-enforced role and scope boundaries in every UI. Review keyboard access, common Android widths, variable-bandwidth behavior and truthful status language. Keep advanced permissions available without exposing unnecessary hierarchy in routine small-operator workflows.

Local development must support immediate authenticated onboarding for isolated test accounts, with no external email dependency. Full verification remains testable locally through the secure local inbox. Cloudflare staging and production must always enforce real email verification. Future development must preserve these boundaries and their regression tests.
