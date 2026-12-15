# Responsible Stay pilot validation plan

## Problem and hypothesis

Shortlet operators need a fair way to communicate property-care expectations, review condition evidence and optionally recognize guests who participate in reasonable conservation and care practices. Today these records are often split across messages, meter photographs and staff recollection. The pilot hypothesis is that a voluntary, evidence-based programme can reduce avoidable disputes and improve operating discipline without blaming guests or turning StayProof into a booking or payment platform.

This is a hypothesis, not completed market research. No operator interview, demand signal or financial saving is claimed yet.

## Proposed guest experience

1. The operator chooses participating apartments and publishes clear terms before participation.
2. Staff explain the optional programme during the existing stay workflow.
3. Staff record whether the guest was informed and voluntarily agreed. No StayProof guest account is required.
4. Where an apartment-specific meter is reliable, authorized staff record opening and closing readings with private photographs. Shared meters, outages and generator operation produce an undetermined result.
5. Existing check-in, checkout, inventory, QR, discrepancy and investigation records provide the property-condition context.
6. A manager reviews the evidence, documents a decision and may approve a reward for fulfilment outside StayProof.
7. Disputed or incomplete cases stay visibly disputed or incomplete. StayProof never automatically attributes damage to a guest.

## Potential value and costs

Potential benefits to validate include fewer avoidable electricity-use incidents, clearer guest expectations, faster evidence review, fewer duplicate goodwill rewards and better records for dispute handling. Savings are not yet quantified and must not be displayed as verified savings.

Implementation and administrative costs include staff explanation and consent recording, meter-photo capture, manager review time, dispute handling, reward fulfilment outside StayProof, privacy/legal review and training. Meter suitability must be assessed apartment by apartment. A shared estate meter is not an apartment measurement.

## Dispute and abuse scenarios

- A guest says participation was not voluntary or terms were disclosed late.
- Staff enter a reading from the wrong meter, unit or time.
- A shared meter, outage, generator or estimated bill is incorrectly treated as guest consumption.
- An existing fault or pre-check-in damage is attributed to the guest.
- Staff activity between checkout and inspection changes the apartment condition.
- A photograph is missing, reused or attached to the wrong stay.
- A manager approves the same reward twice or records fulfilment without an external reference.
- A guest disputes the decision or reward terms changed after check-in.

Controls include immutable per-stay rule snapshots, explicit reliability states, private evidence reuse, unresolved-investigation blocking, append-oriented review history, optimistic concurrency and unique approval/fulfilment records.

## Operator validation

Recruit a small, diverse set of Nigerian shortlet/hotel operators only after product-owner approval. Include one-apartment operators and multi-location managers. For each operator:

- Observe the current check-in, meter and checkout process.
- Confirm whether apartment-specific meters exist and when readings are trustworthy.
- Test the wording for clarity, voluntariness and reasonableness.
- Run a time-boxed synthetic or staff-only rehearsal before real guests.
- Record staff time, incomplete evidence, disputes, programme opt-in and externally fulfilled rewards.
- Interview staff and participating guests with consent; keep raw personal data outside product analytics unless separately approved.

Do not infer demand from sign-ups, page views or this implementation alone.

## Pilot success criteria

Targets must be agreed with operators before a real pilot. Recommended measurable gates are:

- At least three operators confirm the problem and willingly run a controlled pilot.
- At least 90% of participating stays retain the exact disclosed rules and voluntary-agreement record.
- At least 95% of eligibility decisions have a documented reason and manager identity.
- Zero duplicate reward approvals or fulfilment records.
- Zero cases where shared/unreliable meter data automatically causes ineligibility.
- Zero automated guest-fault findings.
- Median staff capture and review time is measured and accepted by pilot operators.
- Dispute rate, evidence-incomplete rate, opt-in rate and externally fulfilled reward rate are reported from actual records.
- Any claimed energy or damage-cost effect uses a documented baseline and is reported as observed association, not guaranteed causation.

Product-owner acceptance, operator validation, privacy/legal approval and real-guest use remain pending.
