export interface CoalitionValue { readonly total: number; readonly allocations: readonly { readonly participantId: string; readonly value: number }[]; readonly status: "READY" | "FAIR_SHARE_UNAVAILABLE_FOR_LARGE_COALITION"; }
const subsets = <T,>(items: readonly T[]) => items.reduce<readonly T[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);
const factorial = (n: number) => Array.from({ length: n }, (_, index) => index + 1).reduce((value, next) => value * next, 1);
/** Exact Shapley allocation of v(S); bounded because enumeration is exponential. */
export function exactShapley(participantIds: readonly string[], value: (coalition: readonly string[]) => number, maxParticipants = 6): CoalitionValue {
  const players = [...new Set(participantIds)].sort();
  if (players.length > maxParticipants) return { total: 0, allocations: [], status: "FAIR_SHARE_UNAVAILABLE_FOR_LARGE_COALITION" };
  const n = players.length; const total = value(players);
  const allocations = players.map((player) => {
    const others = players.filter((item) => item !== player);
    const contribution = subsets(others).reduce((sum, coalition) => sum + (factorial(coalition.length) * factorial(n - coalition.length - 1) / factorial(n)) * (value([...coalition, player]) - value(coalition)), 0);
    return { participantId: player, value: Number.isFinite(contribution) ? contribution : 0 };
  });
  return { total, allocations, status: "READY" };
}
