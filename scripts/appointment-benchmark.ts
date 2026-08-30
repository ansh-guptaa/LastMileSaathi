import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  appointmentBenchmarkConfiguration,
  appointmentBenchmarkCsv,
  runLargeAppointmentBenchmark,
} from "../src/domain/appointmentBenchmarkExport";

const artifact = runLargeAppointmentBenchmark();
const outputDir = resolve("artifacts/benchmarks");
mkdirSync(outputDir, { recursive: true });
writeFileSync(
  resolve(outputDir, "appointment-aware-latest.json"),
  `${JSON.stringify(artifact, null, 2)}\n`,
);
writeFileSync(
  resolve(outputDir, "appointment-aware-latest.csv"),
  `${appointmentBenchmarkCsv(artifact)}\n`,
);

console.log(`Appointment-aware benchmark ${artifact.version}`);
console.log(
  `Seeds: ${appointmentBenchmarkConfiguration.seedsPerCongestion} per congestion × ${appointmentBenchmarkConfiguration.congestionLevels.length} = ${appointmentBenchmarkConfiguration.seedsPerCongestion * appointmentBenchmarkConfiguration.congestionLevels.length} paired comparisons`,
);
for (const congestion of appointmentBenchmarkConfiguration.congestionLevels) {
  const result = artifact.byCongestion[congestion];
  const queue = result.aggregates.aware.queueMinutes;
  const dwell = result.aggregates.aware.dwellMinutes;
  const detention = result.aggregates.aware.modeledDetention;
  const sla = result.aggregates.aware.slaCompliancePct;
  const contribution = result.aggregates.aware.carrierContribution;
  console.log(
    `${congestion}: better ${result.aggregates.wins.better}, neutral ${result.aggregates.wins.neutral}, worse ${result.aggregates.wins.worse} | aware queue mean/median/p10/p90 ${queue.mean.toFixed(1)}/${queue.median.toFixed(1)}/${queue.p10.toFixed(1)}/${queue.p90.toFixed(1)} min | dwell ${dwell.mean.toFixed(1)} min | detention ₹${detention.mean.toFixed(0)} | SLA ${sla.mean.toFixed(1)}% | contribution ₹${contribution.mean.toFixed(0)}`,
  );
}
console.log(`Runtime: ${artifact.runtimeMs} ms`);
console.log(`Wrote ${resolve(outputDir, "appointment-aware-latest.json")}`);
