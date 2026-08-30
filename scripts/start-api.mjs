import { spawn } from "node:child_process";
import net from "node:net";

const port = Number(process.env.API_PORT ?? 8788);
const tsx = new URL("../node_modules/.bin/tsx", import.meta.url).pathname;
const restartDelayMs = 1_000;
const startupGraceMs = 15_000;
let child;
let startedAt = 0;
let failedChecks = 0;
let stopping = false;
let restartTimer;

const isListening = () => new Promise((resolve) => {
  const socket = net.createConnection({ host: "127.0.0.1", port });
  const finish = (ready) => { socket.destroy(); resolve(ready); };
  socket.setTimeout(800);
  socket.once("connect", () => finish(true));
  socket.once("timeout", () => finish(false));
  socket.once("error", () => finish(false));
});

const scheduleRestart = () => {
  if (stopping || restartTimer) return;
  restartTimer = setTimeout(() => { restartTimer = undefined; start(); }, restartDelayMs);
};

function start() {
  if (stopping) return;
  startedAt = Date.now(); failedChecks = 0;
  child = spawn(tsx, ["watch", "server/index.ts"], { cwd: process.cwd(), env: process.env, stdio: "inherit" });
  child.once("error", (error) => { console.error("API watcher failed to start", error); scheduleRestart(); });
  child.once("exit", (code, signal) => {
    child = undefined;
    if (!stopping) console.error(`API watcher stopped (${signal ?? code ?? "unknown"}); restarting.`);
    scheduleRestart();
  });
}

const healthTimer = setInterval(async () => {
  if (stopping || !child || Date.now() - startedAt < startupGraceMs) return;
  if (await isListening()) { failedChecks = 0; return; }
  failedChecks += 1;
  if (failedChecks < 3) return;
  console.error(`API port ${port} stopped responding; restarting the watcher.`);
  failedChecks = 0;
  child.kill("SIGTERM");
}, 3_000);

const stop = (signal) => {
  if (stopping) return;
  stopping = true;
  clearInterval(healthTimer);
  if (restartTimer) clearTimeout(restartTimer);
  if (child) child.kill(signal);
};

process.once("SIGINT", () => stop("SIGINT"));
process.once("SIGTERM", () => stop("SIGTERM"));
start();
