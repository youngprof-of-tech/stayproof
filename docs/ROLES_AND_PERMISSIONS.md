# Roles and permissions

Authorization combines a capability, an organization membership and a resource scope. Role names are convenient policy bundles, not client-trusted claims.

| Role                       | Default scope                 | Typical capabilities                                             |
| -------------------------- | ----------------------------- | ---------------------------------------------------------------- |
| Owner                      | organization                  | governance, all locations, sensitive approvals                   |
| Company manager            | organization                  | portfolio and operational management without ownership transfer  |
| Location manager           | assigned locations            | manage descendants, jobs, investigations and reports in scope    |
| Cleaner                    | assigned jobs                 | view instructions, draft and submit assigned work                |
| Cleaning-company personnel | assigned jobs                 | same minimum job scope through an approved supplier relationship |
| Maintenance                | assigned locations/items/work | view relevant history and record authorized service activity     |
| Security                   | assigned locations/incidents  | view and record security-relevant operational events             |

Company and location roles do not automatically grant sensitive governance actions. Cleaner access expires or becomes read-only after the job window according to policy. Evidence access follows the underlying job, issue or location and the user’s action capability.

Every list, count, export and object lookup applies the same scope rules. Parent access does not permit crossing organizations. Assignment changes are audited. Sensitive grants, ownership changes, bulk exports and destructive actions may require step-up or separate approval.

Phase 3 must include negative tests for cross-organization access, unassigned locations, unassigned jobs, retired memberships, guessed IDs and scoped aggregate leakage.
