# WF-012 — Benchmark Lab

## Purpose

Run deterministic comparisons for fleet, physical, appointment, opportunity and frozen compliance behavior.

## Primary Role / Entry Point

Operations → Benchmark lab.

## Happy Path / Alternate Paths

Run the chosen seeded comparison, inspect drilldown/tabular result and batch summary. Physical and appointment benchmarks are local deterministic calculations; opportunity uses the same event/constraint policy; compliance uses its frozen 43-case corpus.

## Failure / Recovery / Persistence

Only Operations can run lab controls. Results persist as summaries and Reset clears them. Existing CLI commands provide repeatable appointment/compliance evidence.

## Evidence / Status

`benchmark.test.ts`, appointment benchmark and twice-run compliance benchmark. **LOCAL BENCHMARK / MODELED DETERMINISTIC INPUT; MEDIUM; VERIFIED.**

