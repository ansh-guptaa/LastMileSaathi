import {
  appointmentClassification,
  appointmentMetricNames,
  runAppointmentBatch,
  type AppointmentBatch,
  type FacilityCongestion,
} from "./benchmark";
import type { AppointmentStrategyMetrics } from "./benchmark";

export interface AppointmentBenchmarkConfiguration {
  readonly version: string;
  readonly seedStart: number;
  readonly seedsPerCongestion: number;
  readonly congestionLevels: readonly FacilityCongestion[];
  readonly optimizer: string;
  readonly routing: string;
  readonly economics: string;
}
export const appointmentBenchmarkConfiguration: AppointmentBenchmarkConfiguration = {
  version: "appointment-aware-v1",
  seedStart: 20260815,
  seedsPerCongestion: 30,
  congestionLevels: ["LOW_CONGESTION", "MEDIUM_CONGESTION", "HIGH_CONGESTION"] as const,
  optimizer: "current deterministic TypeScript constraint engine",
  routing: "fixture-road-matrix-v1",
  economics: "pricing-v1",
};

export const appointmentBenchmarkSeeds = (
  seedStart = appointmentBenchmarkConfiguration.seedStart,
  count = appointmentBenchmarkConfiguration.seedsPerCongestion,
) => Array.from({ length: count }, (_, index) => seedStart + index);

export interface AppointmentBenchmarkArtifact {
  readonly version: string;
  readonly configuration: AppointmentBenchmarkConfiguration & {
    readonly seedIds: readonly number[];
  };
  readonly runtimeMs: number;
  readonly generatedAt: string;
  readonly byCongestion: Record<
    FacilityCongestion,
    {
      readonly seedIds: readonly number[];
      readonly aggregates: Pick<
        AppointmentBatch["byCongestion"][FacilityCongestion],
        "agnostic" | "aware" | "wins"
      >;
      readonly perSeed: readonly {
        readonly seed: number;
        readonly classification: "BETTER" | "NEUTRAL" | "WORSE";
        readonly agnostic: Record<(typeof appointmentMetricNames)[number], number>;
        readonly aware: Record<(typeof appointmentMetricNames)[number], number>;
        readonly planComparison: AppointmentBatch["byCongestion"][FacilityCongestion]["comparisons"][number]["planComparison"];
      }[];
    }
  >;
}

const metricRecord = (metrics: AppointmentStrategyMetrics) =>
  Object.fromEntries(appointmentMetricNames.map((name) => [name, metrics[name]])) as Record<
    (typeof appointmentMetricNames)[number],
    number
  >;

/** Builds a stable artifact. Only generatedAt and runtimeMs vary between identical runs. */
export function buildAppointmentBenchmarkArtifact(
  batch: AppointmentBatch,
  runtimeMs: number,
  generatedAt: string,
  config: AppointmentBenchmarkConfiguration = appointmentBenchmarkConfiguration,
): AppointmentBenchmarkArtifact {
  const seedIds = appointmentBenchmarkSeeds(config.seedStart, batch.seedCount);
  const byCongestion = {} as AppointmentBenchmarkArtifact["byCongestion"];
  for (const congestion of config.congestionLevels) {
    const aggregate = batch.byCongestion[congestion];
    byCongestion[congestion] = {
      seedIds,
      aggregates: {
        agnostic: aggregate.agnostic,
        aware: aggregate.aware,
        wins: aggregate.wins,
      },
      perSeed: aggregate.comparisons.map((comparison) => ({
        seed: comparison.seed,
        classification: appointmentClassification(comparison),
        agnostic: metricRecord(comparison.agnostic),
        aware: metricRecord(comparison.aware),
        planComparison: comparison.planComparison,
      })),
    };
  }
  return {
    version: config.version,
    configuration: { ...config, seedIds },
    runtimeMs: Math.round(runtimeMs),
    generatedAt,
    byCongestion,
  };
}

export function runLargeAppointmentBenchmark(now = new Date().toISOString()) {
  const started = performance.now();
  const batch = runAppointmentBatch(
    appointmentBenchmarkConfiguration.seedStart,
    appointmentBenchmarkConfiguration.seedsPerCongestion,
  );
  return buildAppointmentBenchmarkArtifact(batch, performance.now() - started, now);
}

export function appointmentBenchmarkCsv(artifact: AppointmentBenchmarkArtifact) {
  const header = ["congestion", "seed", "classification", "strategy", ...appointmentMetricNames].join(",");
  const rows = (Object.keys(artifact.byCongestion) as FacilityCongestion[]).flatMap((congestion) =>
    artifact.byCongestion[congestion].perSeed.flatMap((item) =>
      (["agnostic", "aware"] as const).map((strategy) =>
        [congestion, item.seed, item.classification, strategy, ...appointmentMetricNames.map((name) => item[strategy][name])].join(","),
      ),
    ),
  );
  return [header, ...rows].join("\n");
}
