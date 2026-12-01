import { panel } from "../../utils/menu.js";
import path from "node:path";
import fs from "fs-extra";
import AdmZip from "adm-zip";

export default {
 config: {
  name: "backup",
  aliases: ["export"],
  description: "💾 Backup bot data, configs, and databases",
  usage: "!backup [data|config|full]",
  role: 3,
  cooldown: 30,
  category: "owner"
 },
 async onRun({ message, args, sock, event }) {
  const type = (args[0] || "data").toLowerCase();
  const jid = event.key.remoteJid;
  if (jid.endsWith("@g.us")) {
   return message.reply("For privacy, run backups in a private chat. Backups can contain saved conversations, account data, and API secrets.");
  }
  const cwd = process.cwd();
  const zip = new AdmZip();
  const rows = [];

  try {
   await sock.sendMessage(jid, { react: { text: "💾", key: event.key } });

   if (type === "config" || type === "full") {
    for (const file of ["config.json", ".env", "package.json"]) {
     const fp = path.join(cwd, file);
     if (await fs.pathExists(fp)) {
      zip.addLocalFile(fp);
      rows.push(`📄 ${file}`);
     }
    }
   }

   if (type === "data" || type === "full") {
    const cacheDir = path.join(cwd, "cache");
    const dataFiles = [
     "accessPolicy.json", "chat_history.json", "chat_log.json",
     "chat_settings.json", "chat_memory.json", "chat_modes.json",
     "chat_automations.json", "config.json", "groupSettings.json",
     "leaderboard.json", "accountSettings.json"
    ];
    for (const file of dataFiles) {
     const fp = path.join(cacheDir, file);
     if (await fs.pathExists(fp)) {
      zip.addLocalFile(fp, "cache/");
      rows.push(`📊 cache/${file}`);
     }
    }
    const dbPath = process.env.SQLITE_PATH || path.join(cwd, "utils", "data", "data.sqlite");
    if (await fs.pathExists(dbPath)) {
     zip.addLocalFile(dbPath, "database/");
     rows.push("🗄️ database/data.sqlite");
    }
   }

   if (!rows.length) {
    return message.reply(panel("💾 Backup / Empty", ["No files found to backup."], "Josh System · Backup"));
   }

   const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
   const fileName = `josh-backup-${type}-${timestamp}.zip`;

   await sock.sendMessage(jid, {
    document: zip.toBuffer(),
    mimetype: "application/zip",
    fileName,
    caption: `💾 *Josh System Backup*\n${rows.join("\n")}\n\n📦 ${rows.length} files archived`
   }, { quoted: event });

   await sock.sendMessage(jid, { react: { text: "✅", key: event.key } });
  } catch (error) {
   await message.reply(panel("💾 Backup / Error", [`❌ ${String(error.message).slice(0, 300)}`], "Josh System · Backup"));
   await sock.sendMessage(jid, { react: { text: "❌", key: event.key } });
  }
 }
};
