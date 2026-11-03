import { panel } from "../../utils/menu.js";
export default {
  config: {
    name: 'gamble',
    description: 'Bet points on a coin flip (Heads/Tails)',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!gamble <amount>"
  },

  async onRun({ sock, event, threadID, message, getUserData, saveTable, senderID, args }) {
    const bet = parseInt(args[0]);

    if (isNaN(bet) || bet < 50) {
      return message.reply("Please enter a valid bet (Minimum 50 points).");
    }

    try {
      const user = await getUserData(senderID);

      if ((user.money || 0) < bet) {
        return message.reply(`You don't have enough points! Balance: ${user.money}`);
      }

      const win = Math.random() < 0.5;

      if (win) {
        user.money += bet;
        await message.react("📈", event);
        await sock.sendMessage(threadID, { text: panel("Coin flip / Result", ["SIDE     HEADS", `CREDIT   ${bet.toLocaleString()} points`, `BALANCE  ${user.money.toLocaleString()} points`]) }, { quoted: event });
      } else {
        user.money -= bet;
        await message.react("📉", event);
        await sock.sendMessage(threadID, { text: panel("Coin flip / Result", ["SIDE     TAILS", `DEBIT    ${bet.toLocaleString()} points`, `BALANCE  ${user.money.toLocaleString()} points`]) }, { quoted: event });
      }

      await saveTable("userData", [user]);

    } catch (error) {
      await sock.sendMessage(threadID, { text: "⚠️ Something went wrong. Please try again." });
    }
  }
};
