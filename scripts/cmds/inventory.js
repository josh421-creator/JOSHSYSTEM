import { panel, numbered } from "../../utils/menu.js";
export default {
  config: {
    name: 'inventory',
    description: 'Check your owned items',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!inventory"
  },

  async onRun({ sock, event, threadID, message, getUserData, senderID }) {
    try {
      const user = await getUserData(senderID);
      const inventory = user.data.inventory || [];

      if (inventory.length === 0) {
        return sock.sendMessage(threadID, { text: panel("Asset inventory", ["ITEMS    0 owned", "Browse available items with !shop."]) }, { quoted: event });
      }

      const itemNames = {
        luck_charm: '🍀 Luck Charm',
        booster: '🚀 Reward Booster',
        vip_card: '🎟️ VIP Card'
      };

      const msg = panel("Asset inventory", [
        `ITEMS    ${inventory.length} owned`, "",
        ...numbered(inventory.map(id => (itemNames[id] || id).replace(/^[^A-Za-z]+/, "")))
      ], "Next: !shop · Josh System");
      await sock.sendMessage(threadID, { text: msg }, { quoted: event });
    } catch (error) {
      await sock.sendMessage(threadID, { text: "⚠️ Something went wrong. Please try again." });
    }
  }
};
