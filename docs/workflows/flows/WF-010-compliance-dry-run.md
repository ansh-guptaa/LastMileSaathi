# WF-010 — Local E-Way Bill dry-run and Part-B recovery

## Purpose

Show source-traceable readiness/recovery without claiming government submission.

## Primary Role / Entry Point

Operations → E-way dry run. Other roles receive constrained projections.

## Preconditions

Seeded goods/EWB drafts, or a new shipment explicitly marked incomplete.

## Happy Path — Step by Step

1. Run preflight; `validateEwayDraft` reports local sourced issues.
2. Prepare generation/update; `prepareDryRun` creates PREPARED payload only.
3. Apply demo update; `applyPreparedDryRun` updates local lifecycle/history to APPLIED_DEMO.
4. After replacement vehicle, Part B becomes STALE. Prepare then apply local update recovers readiness.

## Failure / Recovery / Role Notes

Invalid preflight blocks update; movement gate reports READY/WARNING/BLOCKED. Driver is read-only. Consolidated readiness is separately validated.

## Reload / Reset / Export

Dry-run records, prepared operations and history persist; reset restores seeded drafts.

## Final Verified Behavior

**LOCAL DRY RUN: NO NIC/GST API CALL.** `compliance-freeze.test.ts`, EWB tests and repeated compliance benchmark verify frozen semantics. HIGH, ~20s, reset capable. **VERIFIED.**

