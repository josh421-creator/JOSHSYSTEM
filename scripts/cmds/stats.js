import os from "node:os";
import { panel } from "../../utils/menu.js";

export function formatBytes(bytes) {
 const value = Math.max(0, Number(bytes) || 0);
 const units = ["B", "KB", "MB", "GB", "TB"];
 const index = value ? Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024))) : 0;
 return `${(value / 1024 ** index).toFixed(2)} ${units[index]}`;
}
export function formatUptime(seconds) {
 const value = Math.max(0, Math.floor(seconds));
 return `${Math.floor(value / 86400)}d ${Math.floor(value / 3600) % 24}h ${Math.floor(value / 60) % 60}m ${value % 60}s`;
}
export default {
 config: { name: "stats", aliases: ["status", "ping"], usage: "!stats",
  description: "Inspect runtime health, session status and resource usage", category: "utility", role: 0 },
 async onRun({ sock, event, threadID, getTable }) {
  const started = Date.now();
  const pending = await sock.sendMessage(threadID, {
   text: panel("System telemetry", ["STATE    Sampling runtime metrics"])
  }, { quoted: event });
  const [users, threads] = await Promise.all([getTable("userData"), getTable("groupData")]);
  const memory = process.memoryUsage();
  const total = os.totalmem(), free = os.freemem(), cpus = os.cpus(), client = global.client;
  const report = panel("System telemetry", [
   "*Runtime*",
   `STATE    ${client.activeSockets.size ? "CONNECTED" : "DISCONNECTED"}`,
   `SESSIONS ${client.activeSockets.size} linked`,
   `UPTIME   ${formatUptime(process.uptime())}`,
   `RESPONSE ${Date.now() - started} ms · Includes message delivery`,
   `NODE     ${process.versions.node}`,
   `PLATFORM ${os.platform()} / ${os.arch()}`, "",
   "*Resources*",
   `PROCESS  ${formatBytes(memory.rss)} RSS`,
   `HEAP     ${formatBytes(memory.heapUsed)} / ${formatBytes(memory.heapTotal)}`,
   `HOST RAM ${formatBytes(total - free)} / ${formatBytes(total)}`,
   `CPU      ${cpus.length} logical cores · ${cpus[0]?.model || "Unavailable"}`, "",
   "*Registry*",
   `MODULES  ${client.commands.size}`, `USERS    ${users.length}`, `GROUPS   ${threads.length}`,
   "INPUT    !commands · Chat opt-in required"
  ], "Josh System · Runtime telemetry");
  await sock.sendMessage(threadID, { text: report, edit: pending.key });
 }
};
