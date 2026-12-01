import { spawn } from "node:child_process";
import { panel } from "../../utils/menu.js";
import os from "node:os";
import path from "node:path";
import fs from "fs-extra";

const TIMEOUT_MS = 60000;
const MAX_OUTPUT = 3800;
const sessions = new Map();
const MAX_SESSIONS = 100;
const MAX_SAVED_SCRIPT_BYTES = 256 * 1024;
const SCRIPT_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}\.(?:sh|js|py)$/i;
const CACHE_DIR = path.join(process.cwd(), "cache", "terminal");

function rememberSession(jid, cwd) {
 sessions.delete(jid);
 sessions.set(jid, cwd);
 while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
}

function sysInfo() {
 const mem = os.totalmem(), free = os.freemem(), used = mem - free;
 const cpus = os.cpus();
 const upSec = os.uptime();
 const h = Math.floor(upSec / 3600), m = Math.floor((upSec % 3600) / 60);
 return [
  `🖥️  ${os.hostname()} · ${os.platform()} ${os.arch()} ${os.release()}`,
  `💾 RAM  ${(used / 1073741824).toFixed(1)}/${(mem / 1073741824).toFixed(1)} GB (${Math.round(used / mem * 100)}%)`,
  `⚡ CPU  ${cpus[0]?.model?.trim() || "unknown"} × ${cpus.length}`,
  `⏱️  UP   ${h}h ${m}m`,
  `📂 CWD  ${process.cwd()}`,
  `🟢 Node ${process.version} · PID ${process.pid}`
 ];
}

function truncate(text, max = MAX_OUTPUT) {
 const clean = String(text).replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "").trim();
 if (clean.length <= max) return clean;
 const half = Math.floor(max / 2) - 20;
 return clean.slice(0, half) + `\n\n... (${clean.length - max} chars trimmed) ...\n\n` + clean.slice(-half);
}

export default {
 config: {
  name: "shell",
  aliases: ["sh", "terminal", "term", "console", "bash"],
  description: "🖥️ Full server terminal — run any command on the host machine",
  usage: "!shell <command> | !shell cd <dir> | !shell info | !shell history | !shell script <name> [args]",
  role: 3,
  cooldown: 2,
  category: "owner"
 },
 async onRun({ message, args, event, sock }) {
  const jid = event.key.remoteJid;
  const sub = (args[0] || "").toLowerCase();
  const savedCwd = sessions.get(jid);
  if (savedCwd) {
   sessions.delete(jid);
   sessions.set(jid, savedCwd);
  }
  const cwd = savedCwd || process.cwd();

  // Change persistent working directory for this chat
  if (sub === "cd") {
   const target = args.slice(1).join(" ").trim() || process.cwd();
   const next = path.resolve(cwd, target);
   if (!await fs.pathExists(next) || !(await fs.stat(next)).isDirectory()) {
    return message.reply(panel("🖥️ Terminal / Error", [`Directory not found: ${next}`], "Josh System · Owner Terminal"));
   }
   rememberSession(jid, next);
   return message.reply(panel("🖥️ Terminal / CWD", [`📂 ${next}`], "Josh System · Owner Terminal"));
  }

  if (sub === "pwd") {
   return message.reply(panel("🖥️ Terminal / CWD", [`📂 ${cwd}`], "Josh System · Owner Terminal"));
  }

  // System info
  if (sub === "info" || sub === "sysinfo" || sub === "system") {
   return message.reply(panel("🖥️ Terminal / System Info", sysInfo(), "Josh System · Owner Terminal"));
  }

  // Command history
  if (sub === "history") {
   await fs.ensureDir(CACHE_DIR);
   const histFile = path.join(CACHE_DIR, "history.json");
   const hist = await fs.pathExists(histFile) ? await fs.readJson(histFile) : [];
   if (!hist.length) return message.reply(panel("🖥️ Terminal / History", ["No commands executed yet."], "Josh System · Owner Terminal"));
   const lines = hist.slice(-15).map((h, i) => `${String(i + 1).padStart(2)} │ ${h.cmd.slice(0, 60)}${h.code !== 0 ? " ❌" : " ✅"} · ${new Date(h.at).toLocaleTimeString()}`);
   return message.reply(panel("🖥️ Terminal / History", lines, "Josh System · Owner Terminal"));
  }

  // Run saved scripts
  if (sub === "script") {
   const scriptName = args[1];
   if (!scriptName) {
    await fs.ensureDir(path.join(CACHE_DIR, "scripts"));
    const scripts = (await fs.readdir(path.join(CACHE_DIR, "scripts"))).filter(f => f.endsWith(".sh") || f.endsWith(".js") || f.endsWith(".py"));
    return message.reply(panel("🖥️ Terminal / Scripts", scripts.length ? scripts.map(s => `📄 ${s}`) : ["No saved scripts. Save one with:", "!shell script save <name> <code>"], "Josh System · Owner Terminal"));
   }
   if (scriptName === "save" && args[2]) {
    const name = args[2];
    const code = args.slice(3).join(" ");
    if (!SCRIPT_NAME_RE.test(name || "")) return message.reply("Use a script name like audit.sh, helper.js, or check.py (letters, numbers, _ and - only).");
    if (!code) return message.reply("Provide the script code after the name.");
    if (Buffer.byteLength(code, "utf8") > MAX_SAVED_SCRIPT_BYTES) return message.reply("Saved scripts are limited to 256 KB.");
    await fs.ensureDir(path.join(CACHE_DIR, "scripts"));
    await fs.writeFile(path.join(CACHE_DIR, "scripts", name), code);
    return message.reply(panel("🖥️ Terminal / Script Saved", [`📄 ${name} saved (${code.length} chars)`], "Josh System · Owner Terminal"));
   }
   if (!SCRIPT_NAME_RE.test(scriptName)) return message.reply("Use a saved .sh, .js, or .py filename.");
   const scriptPath = path.join(CACHE_DIR, "scripts", scriptName);
   if (!await fs.pathExists(scriptPath)) return message.reply(`Script "${scriptName}" not found.`);
   const ext = path.extname(scriptName);
   const runner = ext === ".js" ? "node" : ext === ".py" ? "python3" : "bash";
   args = [runner, scriptPath, ...args.slice(2)];
  }

  const input = sub === "script" ? args.join(" ") : args.join(" ");
  if (!input) {
   return message.reply(panel("🖥️ Terminal / Console", [
    "ACCESS   OWNER ONLY",
    "",
    "📌 *Commands*",
    "!shell <command>        Run any shell command",
    "!shell info             System information",
    "!shell history          Command history",
    "!shell script           List/run saved scripts",
    "!shell script save <n>  Save a reusable script",
    "",
    "📌 *Examples*",
    "!shell ls -la",
    "!shell df -h",
    "!shell git status",
    "!shell npm test",
    "!shell cat /etc/os-release",
    "!shell top -bn1 | head -20",
    "!shell docker ps",
   ], "Josh System · Owner Terminal"));
  }

  // React to show execution started
  await sock.sendMessage(event.key.remoteJid, { react: { text: "⚡", key: event.key } });

  return new Promise(async (resolve) => {
   let stdout = "", stderr = "", killed = false;
   const startTime = Date.now();

   const proc = spawn(input, {
    shell: true,
    cwd,
    env: { ...process.env, TERM: "dumb", NO_COLOR: "1", FORCE_COLOR: "0" },
    timeout: TIMEOUT_MS
   });

   const timer = setTimeout(() => {
    killed = true;
    proc.kill("SIGKILL");
   }, TIMEOUT_MS);

   proc.stdout.on("data", chunk => { stdout += chunk; if (stdout.length > MAX_OUTPUT * 2) { killed = true; proc.kill(); } });
   proc.stderr.on("data", chunk => { stderr += chunk; if (stderr.length > MAX_OUTPUT * 2) { killed = true; proc.kill(); } });

   proc.on("error", error => {
    clearTimeout(timer);
    message.reply(panel("🖥️ Terminal / Error", [`❌ ${error.message}`], "Josh System · Owner Terminal"));
    resolve();
   });

   proc.on("close", async code => {
    clearTimeout(timer);
    const elapsed = Date.now() - startTime;
    const elapsedStr = elapsed > 1000 ? `${(elapsed / 1000).toFixed(1)}s` : `${elapsed}ms`;

    // Save to history
    try {
     await fs.ensureDir(CACHE_DIR);
     const histFile = path.join(CACHE_DIR, "history.json");
     const hist = await fs.pathExists(histFile) ? await fs.readJson(histFile) : [];
     hist.push({ cmd: input.slice(0, 200), code, at: Date.now(), ms: elapsed });
     if (hist.length > 100) hist.splice(0, hist.length - 100);
     await fs.writeJson(histFile, hist);
    } catch (e) {}

    const rows = [];
    if (killed) rows.push("⚠️ Output was truncated or command timed out.");
    if (stdout.trim()) rows.push("*stdout:*", "```", truncate(stdout), "```");
    if (stderr.trim()) rows.push(stdout.trim() ? "" : "", "*stderr:*", "```", truncate(stderr), "```");
    if (!stdout.trim() && !stderr.trim()) rows.push(code === 0 ? "✅ Command completed with no output." : `❌ Command exited with code ${code}, no output.`);
    rows.push("", `⏱️ ${elapsedStr} · exit ${code}${killed ? " (killed)" : ""}`);

    const icon = code === 0 ? "✅" : "❌";
    await message.reply(panel(`🖥️ Terminal / ${icon} Result`, rows, "Josh System · Owner Terminal"));
    await sock.sendMessage(event.key.remoteJid, { react: { text: code === 0 ? "✅" : "❌", key: event.key } });
    resolve();
   });
  });
 }
};
