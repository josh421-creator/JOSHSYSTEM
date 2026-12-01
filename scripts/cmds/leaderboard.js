import { panel, numbered, clean } from "../../utils/menu.js";
import { getTopUsersByMoney } from "../../utils/data.js";
export default {
  config: {
    name: 'leaderboard',
    description: 'See the top users with the most points',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!leaderboard"
  },

  async onRun({ sock, event, threadID, message }) {
    try {
      const topUsers = await getTopUsersByMoney(10);

      if (!topUsers.length) {
        return sock.sendMessage(threadID, { text: panel("Economy leaderboard", ["No rankings recorded yet."]) });
      }

      const leaderboardMsg = panel("Economy leaderboard", [
        "ORDER    Highest points first", "",
        ...numbered(topUsers.map(user => `${clean(user.name || "Unknown User")} · ${(user.money || 0).toLocaleString()} points`))
      ], "Josh System · Global rankings");
      await sock.sendMessage(threadID, { text: leaderboardMsg.trim() }, { quoted: event });
      await message.react("🏆", event);

    } catch (error) {
      await message.react("❌", event);
      await sock.sendMessage(threadID, { text: "⚠️ Couldn't load the leaderboard right now. Try again in a moment." });
    }
  }
};
