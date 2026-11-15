# Delivery roadmap

Each phase requires a separately approved implementation prompt.

| Phase | Scope                                               | Exit gate                                                                      |
| ----- | --------------------------------------------------- | ------------------------------------------------------------------------------ |
| 0     | repository recovery and documentation baseline      | reproducible repository and documented gaps                                    |
| 1     | project foundation                                  | builds, tests, local D1 health and provider boundaries validated               |
| 2     | authentication, organizations and access foundation | real sessions and membership isolation validated                               |
| 3     | hierarchy, scoped roles and persistent inventory    | hierarchy, assignment isolation and inventory invariants pass tests            |
| 4A    | templates and cleaning lifecycle                    | job assignment, offline-safe draft/submission and review pass workflow tests   |
| 4B    | private evidence and comparison                     | upload/delivery, derivatives, trust labels and comparisons pass security tests |
| 4C    | guest condition and discrepancy investigation       | stays remain distinct from cleaning and neutral investigations pass tests      |
| 5     | operational dashboard and maintenance basics        | real scoped projections and basic service history pass tests                   |
| Later | Guard Lite simulation, then hardware pilots         | existing inventory is reused and device integrity is demonstrated              |

Phase 3 implements only locations, optional buildings, units, rooms/shared areas, scoped role assignments and six inventory kinds. Include a shared facility with service links, standalone-apartment path, authorization tests and versioned migrations. Exclude images, inspections, cleaning workflows, dashboards, QR codes, billing and hardware.

Phase 4A must prove jobs without image storage. Phase 4B follows accepted access and retention policy. Phase 4C adds occupancy evidence without turning a cleaning job into a stay. Hardware starts only after software workflows stabilize.
