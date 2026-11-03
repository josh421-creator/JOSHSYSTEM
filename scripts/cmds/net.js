import { panel, clean } from "../../utils/menu.js";
export default {
  config: {
    name: 'net',
    description: 'View your profile and global ranking',
    role: 0,
    category: "info",
    maintainer: "Josh",
    usage: "!net"
  },

  async onRun({ sock, event, threadID, message, getUserData, getTable, senderID }) {
    try {
      const user = await getUserData(senderID);
      const allUsers = await getTable("userData");

      const rank = allUsers
        .sort((a, b) => (b.money || 0) - (a.money || 0))
        .findIndex(u => u.id === senderID) + 1;

      const inventory = user.data.inventory || [];
      const isVIP = inventory.includes('vip_card');

      const profileMsg = panel("Operator profile", [
        `NAME     ${clean(user.name || "Unknown")}`,
        `TIER     ${isVIP ? "VIP" : "STANDARD"}`,
        `POINTS   ${user.money.toLocaleString()}`,
        `RANK     #${rank} globally`,
        `COMMANDS ${user.msgCount || 0} recorded`,
        `ASSETS   ${inventory.length} owned`
      ], "Next: !inventory · !leaderboard · Josh System");
      await sock.sendMessage(threadID, { text: profileMsg }, { quoted: event });
      await message.react("👤", event);

    } catch (error) {
      await sock.sendMessage(threadID, { text: "⚠️ Something went wrong. Please try again." });
    }
  }
};
