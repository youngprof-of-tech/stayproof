# Security model

Security is enforced server-side at organization, location, job and action scope. A hidden control, client-supplied organization ID or signed-in session is never sufficient authorization.

## Authorization

Authenticate the server-managed session, resolve active membership, load the target inside the tenant boundary, then evaluate capability and assignment. Company managers may span their organization. Location managers are restricted to assigned locations. Cleaners and cleaning-company personnel receive assigned-job context only. Maintenance and security users receive explicitly assigned operational scope.

Repositories require tenant keys or an authorization scope. Cross-tenant identifiers receive a non-disclosing response. Mutations recheck scope and state at commit time.

## Evidence protection

- Originals and derivatives are private by default.
- Upload and delivery require authorization to the related subject.
- Validate type, size and decodability and use opaque object keys.
- Preserve originals and digests while producing safe display derivatives.
- Store server receipt time separately from untrusted device capture time.
- Strip unsafe metadata from derivatives.

The system establishes what the server received and when. It does not call device time, content or authorship authenticated without a later trusted-capture mechanism.

## Misuse resistance

Submissions, evidence and findings cannot be silently overwritten. Corrections create versions and audit events. Sensitive role grants, ownership transfer, destructive retention changes and evidence removal may require a second authorized reviewer. Routine work does not require universal dual approval.

Audit records include actor, organization, effective scope, action, target, correlation and server time. They exclude secrets and unnecessary personal data. Application permissions and restricted production access enforce append-only behavior. It is not described as tamper-proof.

Use secure HTTP-only cookies, CSRF defenses, rate limits, schema validation, parameterized queries, idempotency keys, separated environments, secret stores and redacted logs. Privacy, retention and legal-hold policy must be approved before production evidence capture.
