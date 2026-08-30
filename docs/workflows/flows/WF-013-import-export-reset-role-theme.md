# WF-013 — Import, export, reset, role and appearance controls

## Purpose

Make the local demo reproducible and recoverable without corrupting a good session.

## Primary Role

All roles through the account menu.

## Happy Path — Step by Step

1. Export serializes current scenario as version 10 JSON.
2. Reset restores canonical fixtures and ScenarioClock.
3. Import validates JSON → version → shape/enums → references → invariants before storage commit, then reloads.
4. Switch role or theme; canonical state remains while visible navigation/projection changes.

## Failure / Recovery

Malformed JSON, future schema, invalid enum/reference/duplicate/invariant reports `IMPORT_*`; current session remains unchanged. Invalid stored legacy state is removed and safely replaced with baseline.

## Evidence / Status

`scenarioPersistence.test.ts`, fixture imports and browser checks. Light/dark/system and narrow UI are sampled, not formal certification. **REAL LOCAL PRODUCT STATE; HIGH; VERIFIED.**

