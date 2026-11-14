# Cost and capacity

5,000 registered users and a path to 20,000+ are planning targets. Registered users alone do not predict request rate. For a first model, assume 20% daily active and 30 API calls per active user. That yields 30,000 daily calls at 5,000 registered users and 120,000 at 20,000, before health probes, jobs or devices. Replace these assumptions with pilot measurements and test shift-change bursts.

Budget Worker requests and CPU, D1 reads/writes and storage, evidence storage and egress, notification delivery, and gateways independently. Gateway traffic scales with connected devices and event frequency. Avoid sending every advertisement to the backend. Photos can dominate storage. Budget separately for backups and incident recovery.

Measure CPU, p95 request latency, rows scanned, stored bytes and peak traffic per workflow. Review [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before setting budgets. Upgrade capacity when forecasts or measured load require it. No cost or throughput benchmark has been established yet.
