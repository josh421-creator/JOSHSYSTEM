import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import log from "./utils/log.js";
const cwd = dirname(fileURLToPath(import.meta.url));
let child, timer, stopping = false, failures = 0;
function start() {
 const started = Date.now();
 child = spawn(process.execPath, ["josh.js"], { cwd, stdio: "inherit" });
 child.on("error", error => log.error(`Cannot start Josh System: ${error.message}`));
 child.on("close", code => {
  if (stopping) return process.exit(0);
  if (code === 0) return process.exit(0);
  failures = Date.now() - started > 60000 ? 0 : failures + 1;
  const delay = code === 2 ? 1000 : Math.min(30000, 1000 * 2 ** Math.min(failures, 5));
  log.warn(`Josh System stopped (${code}). Restarting in ${delay / 1000}s.`);
  timer = setTimeout(start, delay);
 });
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
 stopping = true;
 clearTimeout(timer);
 if (child && child.exitCode === null) child.kill(signal);
 else process.exit(0);
});
start();
