import { describe, expect, it } from "vitest";
import {
  appointmentBenchmarkConfiguration,
  appointmentBenchmarkCsv,
  appointmentBenchmarkSeeds,
  buildAppointmentBenchmarkArtifact,
} from "./appointmentBenchmarkExport";
import { runAppointmentBatch } from "./benchmark";

describe("appointment benchmark export", () => {
  it("uses thirty unique deterministic seed ids for every congestion class", () => {
    const seeds = appointmentBenchmarkSeeds();
    expect(seeds).toHaveLength(30);
    expect(new Set(seeds).size).toBe(30);
    expect(seeds).toEqual(appointmentBenchmarkSeeds());
  });

  it("keeps a repeatable per-seed artifact and complete aggregate counts", () => {
    const first = buildAppointmentBenchmarkArtifact(runAppointmentBatch(74, 3), 1, "first", {
      ...appointmentBenchmarkConfiguration,
      seedStart: 74,
      seedsPerCongestion: 3,
    });
    const second = buildAppointmentBenchmarkArtifact(runAppointmentBatch(74, 3), 2, "second", {
      ...appointmentBenchmarkConfiguration,
      seedStart: 74,
      seedsPerCongestion: 3,
    });
    for (const level of appointmentBenchmarkConfiguration.congestionLevels) {
      expect(first.byCongestion[level].perSeed).toHaveLength(3);
      expect(first.byCongestion[level].aggregates.wins.better + first.byCongestion[level].aggregates.wins.neutral + first.byCongestion[level].aggregates.wins.worse).toBe(3);
      expect(first.byCongestion[level].perSeed).toEqual(second.byCongestion[level].perSeed);
      expect(Number.isFinite(first.byCongestion[level].aggregates.aware.queueMinutes.mean)).toBe(true);
    }
    expect(JSON.parse(JSON.stringify(first)).configuration.seedIds).toEqual([74, 75, 76]);
    expect(appointmentBenchmarkCsv(first).split("\n")).toHaveLength(19);
  });
});
