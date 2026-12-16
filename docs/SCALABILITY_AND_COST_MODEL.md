# Scalability and cost model

Date checked: 2026-12-16. Currency: USD. This is a sensitivity model, not a quote.

## Assumptions

- 20% of registered users are monthly active; four API requests per active user per active day over 20 days.
- One unit per five registered users; six turnovers per unit monthly.
- Twelve photographs per turnover; 2.9 MB per original plus required variants; 12-month retained steady-state is shown.
- Two transactional emails per monthly active user.
- Worker average CPU is unknown and therefore must be measured before a binding forecast.

| Registered | Monthly active | Units | Worker requests/month | Evidence added/month | 12-month evidence | Email/month |
| ---------: | -------------: | ----: | --------------------: | -------------------: | ----------------: | ----------: |
|        100 |             20 |    20 |                 1,600 |               4.2 GB |             50 GB |          40 |
|        500 |            100 |   100 |                 8,000 |              20.9 GB |            251 GB |         200 |
|      1,000 |            200 |   200 |                16,000 |              41.8 GB |            502 GB |         400 |
|      5,000 |          1,000 | 1,000 |                80,000 |             208.8 GB |          2,506 GB |       2,000 |
|     20,000 |          4,000 | 4,000 |               320,000 |             835.2 GB |         10,022 GB |       8,000 |

## Provider model

Cloudflare Workers Free allows 100,000 requests/day with a 10 ms CPU limit. Workers Standard starts at $5/month and includes 10 million requests plus 30 million CPU-ms; excess is $0.30/million requests and $0.02/million CPU-ms. D1 Free includes 5 million rows read/day, 100,000 rows written/day and 5 GB; Paid includes 25 billion reads/month, 50 million writes/month and 5 GB before overage. R2 Standard includes 10 GB-month, one million Class A and ten million Class B operations; the announced 2027 storage price is $0.0185/GB-month, Class A $4.50/million and Class B $0.36/million, with free egress. Resend Free provides 3,000 emails/month subject to 100/day; Pro is $20/month for 50,000.

Official references: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Resend pricing](https://resend.com/pricing).

| Registered | Indicative platform floor/month | Dominant variable                                           |
| ---------: | ------------------------------: | ----------------------------------------------------------- |
|        100 |              $5–$6 after launch | Paid Worker baseline and roughly 40 GB billable evidence    |
|        500 |                          $9–$10 | Roughly 241 GB billable R2 storage                          |
|      1,000 |                         $14–$15 | Roughly 492 GB billable R2 storage                          |
|      5,000 |                         $51–$55 | Roughly 2.5 TB evidence; actual D1/CPU depends on telemetry |
|     20,000 |                       $210–$220 | Roughly 10 TB evidence plus Resend Pro                      |

These floors exclude taxes, custom-domain registration, legal work, staff, support, backups outside included services and image-processing CPU. Evidence retention assumptions dominate; no destructive lifecycle policy may be activated before privacy/legal approval.

## Upgrade triggers

- Move from Free to Workers Paid before a customer pilot: free daily quotas fail closed and are not an availability plan.
- Revisit image size/retention when R2 exceeds 100 GB or 60% of the approved budget.
- Investigate PostgreSQL when sustained hot-tenant write contention, migration/restore time, query-plan limits or D1 single-thread behaviour breaches SLOs—not merely at a user-count threshold.
- Preserve repository/storage/email ports so Cloudflare and Resend can be replaced without changing domain rules.
