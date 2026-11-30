import { execSync } from "node:child_process";
import { panel } from "../../utils/menu.js";
import path from "node:path";
import fs from "fs-extra";

export default {
 config: {
  name: "update",
  aliases: ["upgrade", "pull"],
  description: "🔄 Pull latest code from GitHub and restart",
  usage: "!update [--force]",
  role: 3,
  cooldown: 30,
  category: "owner"
 },
 async onRun({ message, args, sock, event }) {
  const force = args.includes("--force") || args.includes("-f");
  const cwd = process.cwd();
  const rows = [];

  try {
   // Show current status
   await sock.sendMessage(event.key.remoteJid, { react: { text: "🔄", key: event.key } });

   let branch, currentCommit;
   try {
    branch = execSync("git branch --show-current", { cwd, timeout: 10000 }).toString().trim();
    currentCommit = execSync("git rev-parse --short HEAD", { cwd, timeout: 10000 }).toString().trim();
    rows.push(`📌 Branch: ${branch}`, `📌 Current: ${currentCommit}`);
   } catch (e) {
    return message.reply(panel("🔄 Update / Error", ["This is not a Git repository.", "Deploy manually or clone from GitHub first."], "Josh System · Update"));
   }

   // Check for local changes
   const status = execSync("git status --porcelain", { cwd, timeout: 10000 }).toString().trim();
   if (status && !force) {
    rows.push("", "⚠️ You have uncommitted changes:", "```", status.slice(0, 500), "```", "", "Use *!update --force* to stash and update anyway.");
    return message.reply(panel("🔄 Update / Local Changes", rows, "Josh System · Update"));
   }

   if (status && force) {
    execSync("git stash", { cwd, timeout: 10000 });
    rows.push("📦 Local changes stashed.");
   }

   // Pull
   const pullOutput = execSync(`git pull --ff-only origin ${branch}`, { cwd, timeout: 30000 }).toString().trim();
   rows.push("", "📥 *Pull result:*", "```", pullOutput.slice(0, 800), "```");

   // Check if package.json changed (need npm install)
   const diffFiles = execSync(`git diff ${currentCommit}..HEAD --name-only`, { cwd, timeout: 10000 }).toString().trim();
   if (diffFiles.includes("package.json") || diffFiles.includes("package-lock.json")) {
    rows.push("", "📦 Dependencies changed, running npm install...");
    try {
     execSync("npm install --omit=dev --no-audit --no-fund", { cwd, timeout: 120000 });
     rows.push("✅ Dependencies updated.");
    } catch (e) {
     rows.push("⚠️ npm install failed: " + String(e.message).slice(0, 150));
    }
   }

   const newCommit = execSync("git rev-parse --short HEAD", { cwd, timeout: 10000 }).toString().trim();
   if (newCommit === currentCommit) {
    rows.push("", "✅ Already up to date. No restart needed.");
    return message.reply(panel("🔄 Update / Current", rows, "Josh System · Update"));
   }

   rows.push("", `✅ Updated: ${currentCommit} → ${newCommit}`, "🔄 Restarting in 3 seconds...");
   await message.reply(panel("🔄 Update / Success", rows, "Josh System · Update"));
   await sock.sendMessage(event.key.remoteJid, { react: { text: "✅", key: event.key } });

   // Delay then restart
   setTimeout(() => process.exit(2), 3000);
  } catch (error) {
   await message.reply(panel("🔄 Update / Error", [`❌ ${String(error.message).slice(0, 300)}`], "Josh System · Update"));
   await sock.sendMessage(event.key.remoteJid, { react: { text: "❌", key: event.key } });
  }
 }
};
