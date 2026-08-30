import { complianceCorpus, runComplianceCorpus } from "../src/domain/complianceCorpus";
import { ewayComplianceProfile } from "../src/domain/eway";

const results = runComplianceCorpus();
const matched = results.filter((item) => item.actual === item.expectedResult);
const falseAccepts = results.filter((item) => item.expectedResult === "INVALID" && item.actual === "VALID");
const falseRejects = results.filter((item) => item.expectedResult === "VALID" && item.actual === "INVALID");
const expectedRules = new Set(complianceCorpus.flatMap((item) => item.expectedRuleIds));
const actualRules = new Set(results.flatMap((item) => item.expectedRuleIds));
console.log("E-Way Bill preflight benchmark");
console.log(`Profile: ${ewayComplianceProfile.id}`);
console.log(`Source snapshot: ${ewayComplianceProfile.sourceSnapshotDate}`);
console.log(`Cases: ${results.length} · Matched outcomes: ${matched.length}/${results.length}`);
console.log(`False accepts: ${falseAccepts.length} · False rejects: ${falseRejects.length}`);
console.log(`Rule coverage: ${actualRules.size}/${expectedRules.size} exercised supported corpus rules · Operation coverage: ${new Set(results.map((item) => item.operation)).size}/${ewayComplianceProfile.supportedOperations.length}`);
for (const operation of ewayComplianceProfile.supportedOperations) {
  const items = results.filter((item) => item.operation === operation);
  if (items.length) console.log(`${operation}: ${items.length} cases · ${items.filter((item) => item.actual === item.expectedResult).length} matched`);
}
for (const item of results.filter((item) => item.actual !== item.expectedResult)) console.log(`Mismatch ${item.id}: expected ${item.expectedResult}, actual ${item.actual}`);
