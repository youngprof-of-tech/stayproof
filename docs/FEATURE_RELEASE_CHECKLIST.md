# StayProof feature and release checklist

“Implemented” never means deployed.

| Capability                         | Implemented | Automated/local tests             | Cloudflare staging  | Human staging test               | Remaining gate                                |
| ---------------------------------- | ----------- | --------------------------------- | ------------------- | -------------------------------- | --------------------------------------------- |
| Authentication and organizations   | Yes         | Passed incl. duplicate protection | Deployed            | Owner flow passed                | Owned sending domain                          |
| Property hierarchy                 | Yes         | Passed                            | Deployed            | Passed                           | None for current scope                        |
| Persistent inventory               | Yes         | Passed                            | Deployed            | Passed                           | None for current scope                        |
| Cleaning workflow                  | Yes         | Passed                            | Deployed            | Passed                           | Public cleaner invitation                     |
| Private cleaning evidence          | Yes         | Passed                            | Deployed            | Pending formal record            | Retention/privacy approval                    |
| Guest stays and overlap protection | Yes         | Passed locally                    | Deployed 2026-12-01 | Pending authenticated test       | Issue #17 human staging acceptance            |
| Pre-check-in inspection            | Yes         | Passed locally                    | Deployed 2026-12-01 | Pending authenticated test       | Issue #17 human staging acceptance            |
| Post-checkout inspection           | Yes         | Passed locally                    | Deployed 2026-12-01 | Pending authenticated test       | Issue #17 human staging acceptance            |
| Before/after comparison            | Yes         | Photos passed at 390px/1440px     | Deployed 2026-12-01 | Pending authenticated/photo test | Issue #17 human staging acceptance            |
| Neutral investigation              | Yes         | Both evidence sets passed locally | Deployed 2026-12-01 | Pending authenticated test       | Issue #17 human staging acceptance            |
| Phase 5 maintenance/Owner Viewer   | No          | Not run                           | Not deployed        | Not tested                       | Separate approval                             |
| Production                         | No          | Not applicable                    | Staging only        | Not applicable                   | Privacy, email, security and release approval |
