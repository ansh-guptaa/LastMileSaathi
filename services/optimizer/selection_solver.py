"""Bounded CP-SAT bundle-selection adapter for LastMileSaathi.

The browser demo computes feasibility and sequencing locally for reliable SIH
operation. This process is the production-facing OR-Tools boundary: it accepts
only already-validated candidate bundles and selects non-overlapping ones.
It deliberately cannot create routes, bypass constraints, or auto-accept a trip.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from ortools.sat.python import cp_model


@dataclass(frozen=True)
class CandidateBundle:
    id: str
    load_ids: tuple[str, ...]
    contribution_paise: int
    recovered_capacity_km_milli: int
    detour_km_milli: int
    service_slack_minutes: int
    vehicle_id: str = ""
    priority_score: int = 0


def balanced_recovery_score(candidate: CandidateBundle) -> int:
    """Deterministic policy matching the client contract at integer scale.

    Contribution and recovered capacity are rewarded; detour is penalized and
    slack is capped. Shipment count is intentionally absent from the objective.
    """
    return (
        candidate.contribution_paise * 8
        + candidate.recovered_capacity_km_milli * 25
        - candidate.detour_km_milli * 65
        + candidate.priority_score * 100_000
        # All other inputs are scaled at 1,000× their display units. Keep
        # schedule slack on the same scale as the browser policy as well.
        + min(candidate.service_slack_minutes, 240) * 2_000
    )


def select_non_overlapping(candidates: Iterable[CandidateBundle]) -> tuple[str, ...]:
    """Select one best bundle for the requested vehicle.

    Candidate feasibility is established before this boundary. The explicit
    one-bundle constraint prevents a single vehicle from receiving parallel,
    otherwise-disjoint routes in the same planning horizon.
    """
    values = tuple(candidates)
    model = cp_model.CpModel()
    chosen = [model.NewBoolVar(f"bundle_{index}") for index in range(len(values))]
    model.Add(sum(chosen) <= 1)
    for load_id in sorted({load for candidate in values for load in candidate.load_ids}):
        model.Add(sum(chosen[index] for index, candidate in enumerate(values) if load_id in candidate.load_ids) <= 1)
    model.Maximize(sum(chosen[index] * balanced_recovery_score(candidate) for index, candidate in enumerate(values)))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 2.0
    solver.parameters.num_search_workers = 1
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return ()
    return tuple(candidate.id for index, candidate in enumerate(values) if solver.BooleanValue(chosen[index]))


def select_fleet_plan(candidates: Iterable[CandidateBundle], time_limit_seconds: float = 2.0) -> tuple[tuple[str, ...], str]:
    """Global set-packing over already feasible route bundles.

    One candidate may be selected for each vehicle and each shipment can occur
    in at most one selected candidate. Feasibility belongs to the caller's
    route evaluator; this boundary only decides the fleet-wide allocation.
    """
    values = tuple(candidates)
    model = cp_model.CpModel()
    chosen = [model.NewBoolVar(f"fleet_bundle_{index}") for index in range(len(values))]
    for vehicle_id in sorted({candidate.vehicle_id for candidate in values}):
        model.Add(sum(chosen[index] for index, candidate in enumerate(values) if candidate.vehicle_id == vehicle_id) <= 1)
    for load_id in sorted({load for candidate in values for load in candidate.load_ids}):
        model.Add(sum(chosen[index] for index, candidate in enumerate(values) if load_id in candidate.load_ids) <= 1)
    model.Maximize(sum(chosen[index] * balanced_recovery_score(candidate) for index, candidate in enumerate(values)))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    solver.parameters.num_search_workers = 1
    status = solver.Solve(model)
    labels = {cp_model.OPTIMAL: "OPTIMAL", cp_model.FEASIBLE: "FEASIBLE", cp_model.UNKNOWN: "TIME_LIMITED", cp_model.MODEL_INVALID: "MODEL_INVALID", cp_model.INFEASIBLE: "INFEASIBLE"}
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return (), labels.get(status, "INFEASIBLE")
    return tuple(candidate.id for index, candidate in enumerate(values) if solver.BooleanValue(chosen[index])), labels[status]
