# StayProof product requirements

StayProof helps Nigerian shortlet operators document valuable assets, compare condition across stays and investigate discrepancies. Verify is the software MVP. Guard Lite is an optional hardware-assisted pilot following physical validation.

## Users and workflows

- Owners configure their organization, manage access and review evidence. Admins manage assigned operational settings. Managers maintain portfolios and review inspections and incidents. Cleaners perform assigned inspections. Security staff review assigned Guard Lite events. Every grant is scoped to an organization and, where applicable, a property assignment.
- Verify registers properties, units and assets with private photos and serial numbers. An operator labels each asset with a QR identifier. Authorized staff scan or search to identify it, record check-in and check-out condition, and report missing or damaged items. Managers review discrepancies and retain attributable evidence and audit history.
- Guard Lite associates optional Minew MBT01 tags with assets, receives observations from an ESP32 gateway and can correlate optional door sensor readings. Authorized owners and security staff receive tamper and device-health notifications. Future adapters may support other BLE, RFID and GPS devices.

## Business and quality requirements

- Every tenant read and write requires server-side membership and operation-specific authorization. QR identifiers carry no credentials and confer no access by themselves.
- Evidence is private. Record actor, timestamp, organization and action for material changes. Preserve original evidence during review and define retention, deletion and export policies before the pilot.
- Record missing or damaged status as an operator observation. BLE readings alone cannot establish exit crossing or guarantee theft prevention. Duplicate gateway observations must be safe to retry.
- Support mobile use on intermittent connections. Show explicit retry and failure states, avoid duplicate writes, and test on representative Android devices. Use keyboard-operable controls and accessible labels.
- Plan for 5,000 registered users initially and validate peak workload before expanding to 20,000+. Maintain versioned schemas and test restoration and export before onboarding customers.

## Acceptance gates

- Automated tenant-isolation tests deny every cross-organization read and write in the supported role matrix.
- A pilot operator completes one full check-in/check-out cycle on a phone and can trace a discrepancy to its asset, evidence, actor and timestamp.
- Repeating a retried inspection submission or simulated event creates one logical record. Unauthorized evidence requests fail.
- Before a Guard Lite pilot, record detection rate, false-alert rate, latency and reconnect recovery on representative sites and agree release thresholds based on the measurements.
- Before a commercial launch, complete a restore rehearsal and document actual recovery time and recoverable data window.

These are proposed product acceptance gates. Operator adoption, connectivity, radio conditions, data retention requirements and notification delivery costs remain risks to validate. Phase 1 delivers the engineering foundation described in the roadmap.
