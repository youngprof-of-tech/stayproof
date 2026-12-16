# Delivery roadmap

Each phase requires a separately approved implementation prompt.

| Phase | Scope                                                 | Exit gate                                                                       |
| ----- | ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| 0     | repository recovery and documentation baseline        | reproducible repository and documented gaps                                     |
| 1     | project foundation                                    | builds, tests, local D1 health and provider boundaries validated                |
| 2     | authentication, organizations and access foundation   | real sessions and membership isolation validated                                |
| 3A    | property hierarchy and location scope                 | implemented and locally validated, pending review                               |
| 3B    | persistent inventory and shared-facility links        | inventory separation, placement and service-link invariants pass tests          |
| 4A    | templates and cleaning lifecycle                      | job assignment, offline-safe draft/submission and review pass workflow tests    |
| 4B    | private evidence and comparison                       | upload/delivery, derivatives, trust labels and comparisons pass security tests  |
| 4C    | guest condition and discrepancy investigation         | stays remain distinct from cleaning and neutral investigations pass tests       |
| 5A    | manager operational overview                          | real scoped counts, filters, action links and authorization tests pass          |
| 5B    | maintenance and asset repair accountability           | assigned repair, private evidence and independent verification pass tests       |
| 5C+   | Owner Viewer and later oversight                      | separately approved read-only oversight passes authorization tests              |
| 6A    | secure team onboarding and scoped invitations         | expiring single-use acceptance and role-specific access pass security tests     |
| 6A.1  | security remediation and operational closure          | verified email, multi-role staging journeys and owner acceptance are recorded   |
| 6B    | evidence privacy, retention and accountability export | authorized immutable reports and non-destructive lifecycle controls pass tests  |
| 6C    | QR asset identification and physical verification     | secure labels and attributable scan history reuse permanent inventory records   |
| 6D    | optional Responsible Stay validation                  | operator demand, manual evidence and external reward model are validated        |
| 6E    | offline and field reliability                         | interrupted workflows recover safely on low-end Android and unreliable networks |
| 7A    | production readiness and commercial pilot             | legal/privacy, capacity, cost, recovery and security gates are approved         |
| 7B    | Guard Lite simulation                                 | simulated signals reuse inventory and measured alert lifecycles pass tests      |
| 7C    | physical hardware integration                         | representative physical pilots establish latency, reliability and false alerts  |

Phase 3A implements locations, optional buildings, units, rooms/shared areas and scoped manager assignments. Phase 3B implements the six persistent inventory kinds, including shared facilities and service links. Images, inspections, cleaning workflows, dashboards, QR codes, billing and hardware remain excluded.

Phase 4A must prove jobs without image storage. Phase 4B follows accepted access and retention policy. Phase 4C adds occupancy evidence without turning a cleaning job into a stay. Hardware starts only after software workflows stabilize.

Phase 5 introduces the separate Owner Viewer only after the authorization, evidence and history it presents are real. It also adds maintenance reporting and assignment, technician submission, functional-test recording and an independent manager verification decision against the persistent Phase 3B asset/facility identity. Neither technician completion nor a photograph is treated as proof of successful repair.

## Current release status

Phase 4C is deployed to Cloudflare staging and the product owner accepted the workflows personally tested on 2026-12-01. Automated authorization coverage remains recorded separately from that manual acceptance. Phase 5A is implemented, locally validated and deployed to the existing Cloudflare staging Worker from `phase-5a/manager-operational-overview`; product-owner Phase 5A acceptance remains pending. Phase 5B maintenance is implemented, locally validated, pushed in draft PR #19 and deployed to the existing staging Worker on 2026-12-03. Public/security live checks passed; authenticated staging workflow and product-owner acceptance remain pending. Phase 5C Owner Viewer is implemented, locally validated, pushed in draft PR #20 and deployed to the existing staging Worker on 2026-12-04. Its backup, additive migration and public/security checks passed; authenticated workflow verification and human acceptance remain pending.

Phase 6A implements secure invitations for Cleaners, Maintenance technicians and Property Owner Viewers by reusing their existing access models. It was locally validated, pushed in draft PR #22 and deployed to the existing Cloudflare staging Worker on 2026-12-14 after a verified backup and additive migration. Public/security checks passed; authenticated role journeys and human acceptance remain pending. Location Manager invitations remain deferred until the membership and location-assignment transition can be made atomic without broadening access. External staging delivery remains disabled until a verified sender domain is configured and explicitly enabled. Phase 5A, 5B and 5C human acceptance remains pending.

Phase 6A.1 remediates cleaner location scope, invitation acceptance races, Team-query information leakage, invitation lifecycle abuse controls and post-acceptance staff revocation. Local tests and CI passed, and the additive migration plus validated code were deployed to staging on 2026-12-14 after a verified backup/restore. Public security checks passed; multi-role staging and product-owner acceptance remain Phase 7A operational gates.

Phase 6B development is authorized independently of domain acquisition. Its local implementation adds immutable private PDF snapshots plus non-destructive retention, hold and lifecycle controls. Local API, security, migration and responsive tests pass; CI, staging deployment and product-owner acceptance are tracked separately. Real external email remains disabled and is not represented as operational.

Phase 6C and its security remediation are implemented, validated and deployed to staging. Physical smartphone/print validation, authenticated multi-role acceptance and product-owner acceptance remain pending.

Phase 6D development is authorized on `phase-6d/responsible-stay`. It implements a disabled-by-default Responsible Stay pilot using versioned rules, voluntary per-stay participation, manual meter observations, existing condition evidence and manager-reviewed external reward records. Operator validation, privacy/legal approval, staging deployment and human acceptance remain separately tracked and must not be inferred from implementation.

Phase 6D.1 closes the independent programme-governance, consent, meter-integrity, reward-revalidation, atomic-audit, replay-authorization, aggregate-count and security-CI findings. Local validation and GitHub CI passed on commit `2e09090`; human acceptance remains separate.

Phase 6E is implemented on `phase-6e/offline-field-reliability` as a portable IndexedDB draft/evidence queue for supported field workflows. Automated browser simulation is not physical low-end Android acceptance. GitHub, staging and human statuses are recorded separately in the Phase 6E report and release checklist.

The approved sequence after closure is Phase 6B evidence privacy, retention and export; Phase 6C QR asset identification; Phase 6D optional Responsible Stay validation; Phase 6E offline reliability; Phase 7A production readiness; Phase 7B Guard Lite simulation; and Phase 7C physical hardware integration. QR labels reuse permanent inventory identities and scanning is not conclusive proof that an asset is physically present. Responsible Stay excludes an internal wallet, automatic transfers and booking-platform scope. No later phase is authorized by this roadmap entry alone.

Phase 7A.1 technical readiness is active on `phase-7a/production-readiness`: security hardening, measurable capacity tooling, database portability, recovery, monitoring, cost and release preparation. Phase 7A.2 remains blocked on a purchased domain, verified external email, authenticated multi-role and physical-device acceptance, privacy/legal approval and explicit commercial authorization. Phase 7B has not started.
