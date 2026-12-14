# StayProof feature and release checklist

“Implemented” never means deployed.

| Capability                         | Implemented | Automated/local tests                       | Cloudflare staging         | Human staging test             | Remaining gate                                          |
| ---------------------------------- | ----------- | ------------------------------------------- | -------------------------- | ------------------------------ | ------------------------------------------------------- |
| Authentication and organizations   | Yes         | Passed incl. duplicate protection           | Deployed                   | Owner flow passed              | Owned sending domain                                    |
| Property hierarchy                 | Yes         | Passed                                      | Deployed                   | Passed                         | None for current scope                                  |
| Persistent inventory               | Yes         | Passed                                      | Deployed                   | Passed                         | None for current scope                                  |
| Cleaning workflow                  | Yes         | Passed                                      | Deployed                   | Passed                         | Public cleaner invitation                               |
| Private cleaning evidence          | Yes         | Passed                                      | Deployed                   | Pending formal record          | Retention/privacy approval                              |
| Guest stays and overlap protection | Yes         | Passed locally                              | Deployed 2026-12-01        | Owner accepted tested workflow | Privacy/retention before real customer use              |
| Pre-check-in inspection            | Yes         | Passed locally                              | Deployed 2026-12-01        | Owner accepted tested workflow | Privacy/retention before real customer use              |
| Post-checkout inspection           | Yes         | Passed locally                              | Deployed 2026-12-01        | Owner accepted tested workflow | Privacy/retention before real customer use              |
| Before/after comparison            | Yes         | Photos passed at 390px/1440px               | Deployed 2026-12-01        | Owner accepted tested workflow | Privacy/retention before real customer use              |
| Neutral investigation              | Yes         | Both evidence sets passed locally           | Deployed 2026-12-01        | Owner accepted tested workflow | Privacy/retention before real customer use              |
| Manager operational overview       | Yes         | Counts, scope, queue and UI passed          | Deployed 2026-12-01        | Pending owner review           | Phase 5A human staging acceptance                       |
| Maintenance and asset repair       | Yes         | Phase 5B workflow and UI passed             | Deployed 2026-12-03        | Pending owner review           | Authenticated live workflow acceptance                  |
| Owner Viewer                       | Yes         | Scope, read-only, evidence and UI passed    | Deployed 2026-12-04        | Pending owner review           | Authenticated staging acceptance                        |
| Team invitations                   | Yes         | Phase 6A security and responsive UI passed  | Deployed 2026-12-14        | Pending owner review           | Verified sender domain and authenticated acceptance     |
| Phase 6A.1 security remediation    | Yes         | Local security and responsive suites passed | Pending updated deployment | Pending owner review           | CI, verified email and authenticated staging acceptance |
| Production                         | No          | Not applicable                              | Staging only               | Not applicable                 | Privacy, email, security and release approval           |
