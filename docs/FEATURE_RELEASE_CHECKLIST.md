# StayProof feature and release checklist

“Implemented” never means deployed.

| Capability                         | Implemented | Automated/local tests             | Cloudflare staging | Human staging test    | Remaining gate                                |
| ---------------------------------- | ----------- | --------------------------------- | ------------------ | --------------------- | --------------------------------------------- |
| Authentication and organizations   | Yes         | Passed incl. duplicate protection | Deployed           | Owner flow passed     | Owned sending domain                          |
| Property hierarchy                 | Yes         | Passed                            | Deployed           | Passed                | None for current scope                        |
| Persistent inventory               | Yes         | Passed                            | Deployed           | Passed                | None for current scope                        |
| Cleaning workflow                  | Yes         | Passed                            | Deployed           | Passed                | Public cleaner invitation                     |
| Private cleaning evidence          | Yes         | Passed                            | Deployed           | Pending formal record | Retention/privacy approval                    |
| Guest stays and overlap protection | Yes         | Passed locally                    | Not deployed       | Not tested            | Owner-approved release                        |
| Pre-check-in inspection            | Yes         | Passed locally                    | Not deployed       | Not tested            | Owner-approved release                        |
| Post-checkout inspection           | Yes         | Passed locally                    | Not deployed       | Not tested            | Owner-approved release                        |
| Before/after comparison            | Yes         | Photos passed at 390px/1440px     | Not deployed       | Not tested            | Issue #17 staging acceptance                  |
| Neutral investigation              | Yes         | Both evidence sets passed locally | Not deployed       | Not tested            | Issue #17 staging acceptance                  |
| Phase 5 maintenance/Owner Viewer   | No          | Not run                           | Not deployed       | Not tested            | Separate approval                             |
| Production                         | No          | Not applicable                    | Staging only       | Not applicable        | Privacy, email, security and release approval |
