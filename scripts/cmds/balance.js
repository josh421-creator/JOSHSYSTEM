import { panel, clean } from "../../utils/menu.js";
export default {
  config: {
    name: 'balance',
    description: 'Check your current point balance',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!balance"
  },

  async onRun({ sock, event, threadID, message, getUserData, senderID }) {
    try {
      const user = await getUserData(senderID);

      const name = user.name || "User";
      const points = user.money || 0;

      const balanceMsg = panel("Point balance", [`OPERATOR ${clean(name)}`, `POINTS   ${points.toLocaleString()}`], "Next: !shop · !transfer · Josh System");

      await sock.sendMessage(threadID, { text: balanceMsg }, { quoted: event });
      await message.react("💳", event);

    } catch (error) {
      await message.react("❌", event);
      await sock.sendMessage(threadID, { text: "⚠️ Could not load your balance right now. Try again in a moment." });
    }
  }
};
