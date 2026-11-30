import { panel } from "../../utils/menu.js";

export default {
 config: {
  name: "restart",
  aliases: ["reboot"],
  description: "🔄 Restart the bot process",
  usage: "!restart",
  role: 3,
  cooldown: 10,
  category: "owner"
 },
 async onRun({ message, sock, event }) {
  const uptime = Math.floor((Date.now() - global.client.startTime) / 1000);
  const h = Math.floor(uptime / 3600), m = Math.floor((uptime % 3600) / 60);
  await message.reply(panel("🔄 Restart", [
   `Session uptime: ${h}h ${m}m`,
   `Connected accounts: ${global.client.activeSockets?.size || 0}`,
   "",
   "🔄 Restarting now..."
  ], "Josh System · Owner"));
  await sock.sendMessage(event.key.remoteJid, { react: { text: "🔄", key: event.key } });
  setTimeout(() => process.exit(2), 2000);
 }
};
