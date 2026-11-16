# StayProof design system

This document turns the brand rules into reusable product-interface decisions. `BRAND_GUIDELINES.md` remains the source of truth for logo usage and brand values.

## Product principles

1. **Manager-first, role-appropriate:** the desktop workspace prioritizes property-manager operations. Cleaner and technician views are narrow, mobile and task-focused. Owner oversight is simple and read-only.
2. **Truth before decoration:** show only records, counts, states and controls backed by implemented behavior and the authenticated user's scope.
3. **Accountability without blame:** name the actor, action, subject, server time, evidence and review state. Observations do not establish fault.
4. **Simple first:** make one apartment quick to configure, while hierarchy and permissions expand without changing its identity.
5. **Field resilient:** use large controls, short forms, visible sync state and low-bandwidth assets for inexpensive Android devices and variable networks.

## Foundations

Use Midnight Teal `#102A2B` for brand foundation and primary actions, Security Teal `#187B73` for links and supporting emphasis, Warm Off-White `#F7F8F4` for the canvas, white for surfaces and Soft Lime `#C8EA91` for restrained focus/accent. Semantic danger must include text or an icon, never color alone.

Typography uses Inter when locally available, then Segoe UI or Arial. Page titles are 26–37px, section headings 18–22px and body copy 13–16px at 1.4 or greater line height. Use the 4px spacing rhythm, primarily 8, 12, 16, 24 and 32px. Controls have 10px radii, cards 12–16px and dialogs 16px.

## Shell and navigation

Wide screens use the 248px sidebar, tablets a compact rail and mobile a bottom navigation bar. Navigation establishes location but visually recedes behind the current task. The selected destination has text and icon treatment, not color alone. Page headers contain one title, useful scope context and at most one primary action. Breadcrumbs preserve location → building → apartment → room context.

## Reusable components

- **Property card:** name, geographical context and real child counts; the entire card may navigate.
- **Summary card:** one authoritative value with a restrained Lucide icon. Never use placeholder statistics.
- **Form:** persistent labels, contextual help, progressive disclosure, inline validation and an explicit submit result.
- **Dialog:** labelled title, focused first useful field, Escape/Cancel support and visible focus containment.
- **Status:** semantic label plus icon/text for assigned, in progress, submitted, reviewed, verified, correction or disputed.
- **Activity entry:** actor, action, subject, server time, evidence availability and verification state. Device time is secondary and labelled.
- **Empty/loading/error:** explain the actual state and the next valid action; skeletons approximate final geometry.

## Responsive and accessibility requirements

Design and test at 360, 390, 768, 1024 and 1440px. Interactive targets are at least 44×44px. Inputs have programmatic labels, icon-only buttons have accessible names, keyboard focus uses the Soft Lime treatment, and reduced-motion preferences disable nonessential animation. Content must not scroll horizontally at common Android widths. Important field workflows avoid hover-only disclosure and minimize typing.

## Accountability patterns

Submission and verification are separate actions performed by attributable identities. Cleaner or technician submission produces a reviewable state; it never silently creates manager approval. Corrections add history rather than replacing it. Evidence remains authorization-scoped, and photographs are described as observations rather than proof of cause or equipment operation.

## Review checklist

Before shipping a user-facing feature, record the actor and job, public design references, supported states, responsive results, keyboard/focus results, authorization tests, empty/loading/error behavior and any low-bandwidth assumptions. Confirm that every visible control works and every displayed metric comes from authoritative data.
