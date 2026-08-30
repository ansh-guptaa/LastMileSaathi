import unittest

from selection_solver import CandidateBundle, balanced_recovery_score, select_fleet_plan, select_non_overlapping


def candidate(identifier: str, loads: tuple[str, ...], contribution: int) -> CandidateBundle:
    return CandidateBundle(identifier, loads, contribution, 3_000, 1_000, 120)


class SelectionSolverTests(unittest.TestCase):
    def test_selects_the_best_candidate_once_for_a_vehicle(self) -> None:
        selected = select_non_overlapping((candidate("one", ("a",), 10_000), candidate("two", ("b",), 20_000)))
        self.assertEqual(selected, ("two",))

    def test_never_selects_overlapping_or_parallel_vehicle_routes(self) -> None:
        selected = select_non_overlapping((candidate("one", ("a",), 20_000), candidate("two", ("a", "b"), 25_000), candidate("three", ("c",), 24_000)))
        self.assertEqual(len(selected), 1)
        self.assertIn(selected[0], {"one", "two", "three"})

    def test_score_preserves_the_browser_policy_scale(self) -> None:
        value = CandidateBundle("policy", ("a",), 125_000, 9_000, 2_000, 300, "", 7)
        self.assertEqual(balanced_recovery_score(value), 125_000 * 8 + 9_000 * 25 - 2_000 * 65 + 7 * 100_000 + 240 * 2_000)

    def test_fleet_selection_allows_two_vehicles_but_never_duplicates_a_load(self) -> None:
        first = CandidateBundle("a", ("load-a",), 20_000, 3_000, 1_000, 120, "truck-a")
        conflicting = CandidateBundle("b", ("load-a", "load-b"), 22_000, 3_000, 1_000, 120, "truck-b")
        independent = CandidateBundle("c", ("load-c",), 19_000, 3_000, 1_000, 120, "truck-b")
        selected, status = select_fleet_plan((first, conflicting, independent))
        self.assertEqual(status, "OPTIMAL")
        self.assertEqual(set(selected), {"a", "c"})


if __name__ == "__main__":
    unittest.main()
