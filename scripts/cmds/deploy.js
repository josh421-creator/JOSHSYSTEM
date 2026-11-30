import { execFileSync } from "node:child_process";
import { panel } from "../../utils/menu.js";

export default {
 config: {
  name: "deploy",
  aliases: ["git"],
  description: "🚀 Git operations — status, log, diff, commit, push",
  usage: "!deploy [status|log|diff|commit <msg>|push|remote]",
  role: 3,
  cooldown: 5,
  category: "owner"
 },
 async onRun({ message, args, sock, event }) {
  const sub = (args[0] || "status").toLowerCase();
  const cwd = process.cwd();

  const git = (gitArgs, timeout = 15000) => {
   try {
    return execFileSync("git", gitArgs, { cwd, timeout, encoding: "utf8" }).trim();
   } catch (e) {
    throw new Error(e.stderr?.trim() || e.message);
   }
  };

  try {
   await sock.sendMessage(event.key.remoteJid, { react: { text: "🚀", key: event.key } });

   switch (sub) {
    case "status": {
     const branch = git(["branch", "--show-current"]);
     const status = git(["status", "--short"]) || "✅ Working tree clean";
     const commit = git(["log", "--oneline", "-1"]);
     return message.reply(panel("🚀 Deploy / Status", [
      `📌 Branch: ${branch}`,
      `📌 Latest: ${commit}`,
      "", "```", status.slice(0, 1500), "```"
     ], "Josh System · Deploy"));
    }
    case "log": {
     const count = Math.min(Math.max(1, Number(args[1]) || 10), 25);
     const log = git(["log", "--oneline", `-${count}`]);
     return message.reply(panel("🚀 Deploy / Log", ["```", log.slice(0, 2500), "```"], "Josh System · Deploy"));
    }
    case "diff": {
     const diff = git(["diff", "--stat"]);
     return message.reply(panel("🚀 Deploy / Diff", [diff ? "```\n" + diff.slice(0, 2500) + "\n```" : "No changes."], "Josh System · Deploy"));
    }
    case "commit": {
     const msg = args.slice(1).join(" ") || `bot: auto-commit ${new Date().toISOString().slice(0, 16)}`;
     git(["add", "-A"]);
     const result = git(["commit", "-m", msg]);
     return message.reply(panel("🚀 Deploy / Committed", ["```", result.slice(0, 1500), "```"], "Josh System · Deploy"));
    }
    case "push": {
     const result = git(["push"], 30000);
     return message.reply(panel("🚀 Deploy / Pushed", ["```", (result || "✅ Pushed to remote.").slice(0, 1500), "```"], "Josh System · Deploy"));
    }
    case "remote": {
     const result = git(["remote", "-v"]);
     return message.reply(panel("🚀 Deploy / Remotes", ["```", result, "```"], "Josh System · Deploy"));
    }
    default:
     return message.reply(panel("🚀 Deploy / Help", [
      "!deploy status        Git status",
      "!deploy log [n]       Recent commits",
      "!deploy diff          Changed files",
      "!deploy commit <msg>  Stage & commit",
      "!deploy push          Push to remote",
      "!deploy remote        Show remotes"
     ], "Josh System · Deploy"));
   }
  } catch (error) {
   await message.reply(panel("🚀 Deploy / Error", [`❌ ${String(error.message).slice(0, 400)}`], "Josh System · Deploy"));
  }
 }
};
