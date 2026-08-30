import { spawn } from "node:child_process";

const optimizerUrl = "http://127.0.0.1:8787/health";

async function optimizerIsReady() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 500);
  try {
    const response = await fetch(optimizerUrl, { signal: controller.signal });
    if (!response.ok) return false;
    const payload = await response.json();
    return payload.service === "last-mile-saathi-optimizer" && payload.status === "ok";
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

if (await optimizerIsReady()) {
  console.log("Optimizer already running on http://127.0.0.1:8787; reusing it.");
  process.exit(0);
}

const child = spawn(".venv/bin/python", ["services/optimizer/server.py"], {
  stdio: "inherit",
});

child.once("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => child.kill(signal));
}
