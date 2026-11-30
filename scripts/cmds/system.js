import os from "node:os";
import { execSync } from "node:child_process";
import { panel } from "../../utils/menu.js";
import db from "../../utils/data.js";

export default {
 config: {
  name: "system",
  aliases: ["sys", "server", "health", "diag"],
  description: "🏥 Server diagnostics, health check, and performance metrics",
  usage: "!system [full|mem|cpu|disk|net|proc|env]",
  role: 3,
  cooldown: 5,
  category: "owner"
 },
 async onRun({ message, args, sock, event }) {
  const sub = (args[0] || "").toLowerCase();
  const mem = os.totalmem(), free = os.freemem(), used = mem - free;
  const cpus = os.cpus();
  const upSec = os.uptime();
  const h = Math.floor(upSec / 3600), m = Math.floor((upSec % 3600) / 60);
  const botUp = Math.floor((Date.now() - global.client.startTime) / 1000);
  const bh = Math.floor(botUp / 3600), bm = Math.floor((botUp % 3600) / 60), bs = botUp % 60;
  const nodeMemory = process.memoryUsage();

  if (sub === "mem" || sub === "memory") {
   return message.reply(panel("🏥 System / Memory", [
    `💾 System RAM`,
    `   Total:  ${(mem / 1073741824).toFixed(2)} GB`,
    `   Used:   ${(used / 1073741824).toFixed(2)} GB (${Math.round(used / mem * 100)}%)`,
    `   Free:   ${(free / 1073741824).toFixed(2)} GB`,
    "",
    `📦 Node.js Process`,
    `   Heap:   ${(nodeMemory.heapUsed / 1048576).toFixed(1)} / ${(nodeMemory.heapTotal / 1048576).toFixed(1)} MB`,
    `   RSS:    ${(nodeMemory.rss / 1048576).toFixed(1)} MB`,
    `   Extern: ${(nodeMemory.external / 1048576).toFixed(1)} MB`
   ], "Josh System · Diagnostics"));
  }

  if (sub === "cpu") {
   const load = os.loadavg();
   return message.reply(panel("🏥 System / CPU", [
    `⚡ ${cpus[0]?.model?.trim() || "Unknown"}`,
    `   Cores:  ${cpus.length}`,
    `   Speed:  ${cpus[0]?.speed || "?"} MHz`,
    `   Load:   ${load.map(l => l.toFixed(2)).join(" / ")} (1/5/15 min)`
   ], "Josh System · Diagnostics"));
  }

  if (sub === "disk") {
   let diskInfo = "Could not read disk info";
   try {
    diskInfo = os.platform() === "win32"
     ? execSync("wmic logicaldisk get size,freespace,caption", { timeout: 5000 }).toString().trim()
     : execSync("df -h / /app 2>/dev/null || df -h /", { timeout: 5000 }).toString().trim();
   } catch (e) { diskInfo = e.message.slice(0, 200); }
   return message.reply(panel("🏥 System / Disk", ["```", diskInfo.slice(0, 1500), "```"], "Josh System · Diagnostics"));
  }

  if (sub === "proc" || sub === "processes") {
   let procInfo = "";
   try {
    procInfo = os.platform() === "win32"
     ? execSync("tasklist /FI \"MEMUSAGE gt 50000\" /FO TABLE /NH", { timeout: 5000 }).toString().trim()
     : execSync("ps aux --sort=-%mem | head -15", { timeout: 5000 }).toString().trim();
   } catch (e) { procInfo = e.message.slice(0, 200); }
   return message.reply(panel("🏥 System / Processes", ["```", procInfo.slice(0, 2000), "```"], "Josh System · Diagnostics"));
  }

  if (sub === "env") {
   const safe = ["NODE_ENV", "PORT", "HOST", "BOT_TZ", "TRANSLATE_DEFAULT", "BUILD_MAX_TOKENS"];
   const rows = safe.map(k => `${k}=${process.env[k] || "(not set)"}`);
   rows.push("", `GROQ_API_KEY=${process.env.GROQ_API_KEY ? "✅ set" : "❌ missing"}`);
   rows.push(`PASTEBIN_API_KEY=${process.env.PASTEBIN_API_KEY ? "✅ set" : "❌ missing"}`);
   rows.push(`IMGBB_API_KEY=${process.env.IMGBB_API_KEY ? "✅ set" : "❌ missing"}`);
   return message.reply(panel("🏥 System / Environment", rows, "Josh System · Diagnostics"));
  }

  // Default: overview
  const sockets = global.client.activeSockets?.size || 0;
  const commands = global.client.commands?.size || 0;
  const rows = [
   `🖥️  *Server*`,
   `   Host:    ${os.hostname()} · ${os.platform()} ${os.arch()}`,
   `   OS:      ${os.release()}`,
   `   Uptime:  ${h}h ${m}m`,
   "",
   `💾 *Memory*`,
   `   RAM:     ${(used / 1073741824).toFixed(1)}/${(mem / 1073741824).toFixed(1)} GB (${Math.round(used / mem * 100)}%)`,
   `   Node:    ${(nodeMemory.heapUsed / 1048576).toFixed(0)} MB heap`,
   "",
   `⚡ *CPU*`,
   `   Model:   ${cpus[0]?.model?.trim().slice(0, 40) || "?"}`,
   `   Cores:   ${cpus.length} · Load: ${os.loadavg()[0].toFixed(2)}`,
   "",
   `🤖 *Bot*`,
   `   Version: v${(await import("../../package.json", { with: { type: "json" } })).default?.version || "?"}`,
   `   Uptime:  ${bh}h ${bm}m ${bs}s`,
   `   Cmds:    ${commands} loaded`,
   `   WA:      ${sockets} account${sockets !== 1 ? "s" : ""} connected`,
   `   Node:    ${process.version}`,
   "",
   "📊 *Detailed views*",
   "!system mem · cpu · disk · proc · env"
  ];

  return message.reply(panel("🏥 System / Overview", rows, "Josh System · Diagnostics"));
 }
};
