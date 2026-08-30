# WF-011 — Exceptions, activity and impact

## Purpose

Expose authoritative operational consequences rather than disconnected alerts.

## Primary Role / Entry Point

Operations → Exceptions, Activity center or Impact.

## Happy Path

1. A planning, facility, POD or compliance mutation creates/reconciles a `TripException` or activity item.
2. Operations filters, acknowledges, acts on or resolves the exception.
3. Impact derives baseline/optimized km, empty km conversion, utilization, SLA and modeled economics from the selected bundle.

## Failure / Recovery / Role / Persistence

Unauthorized actions are denied. Exceptions and activity persist; reset clears them. Impact makes no claim that converted empty km automatically eliminates vehicle km.

## Evidence / Status

Operations/compliance/domain tests and browser Dispatch/Exception surfaces. **REAL LOCAL READ MODEL / MODELED ESTIMATE; MEDIUM; VERIFIED.**

