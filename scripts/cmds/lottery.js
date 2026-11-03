import { panel, clean } from "../../utils/menu.js";
export default {
  config: {
    name: 'lottery',
    description: 'Buy a lottery ticket for 500 points',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!lottery [buy/info/draw]"
  },

  async onRun({ sock, event, threadID, message, getUserData, saveTable, senderID, args }) {
    const ticketPrice = 500;
    const systemID = 'LOTTERY_SYSTEM';

    try {
      const user = await getUserData(senderID);
      const lottoData = await getUserData(systemID);

      lottoData.data.pool = lottoData.data.pool || [];
      const subCommand = args[0]?.toLowerCase();

      if (!subCommand || subCommand === 'info') {
        const totalPot = lottoData.data.pool.length * ticketPrice;
        const userTickets = lottoData.data.pool.filter(id => id === senderID).length;
        return sock.sendMessage(threadID, {
          text: panel("Lottery / Pool", [`POT      ${totalPot.toLocaleString()} points`, `TICKETS  ${lottoData.data.pool.length} total · ${userTickets} yours`, `ENTRY    ${ticketPrice} points per ticket`, "", "!lottery buy · !lottery draw"], "Josh System · Virtual economy")
        }, { quoted: event });
      }

      if (subCommand === 'buy') {
        if (user.money < ticketPrice) return message.reply("You don't have enough points (500 pts).");

        user.money -= ticketPrice;
        lottoData.data.pool.push(senderID);

        await saveTable("userData", [user, lottoData]);
        await message.react("🎫", event);
        return sock.sendMessage(threadID, { text: `✅ You bought 1 ticket! The pot is now ${(lottoData.data.pool.length * ticketPrice).toLocaleString()} pts.` });
      }

      if (subCommand === 'draw') {
        if (lottoData.data.pool.length < 2) return message.reply("Need at least 2 tickets to draw.");

        const winnerID = lottoData.data.pool[Math.floor(Math.random() * lottoData.data.pool.length)];
        const winner = await getUserData(winnerID);
        const prize = lottoData.data.pool.length * ticketPrice;

        winner.money += prize;
        const winnerName = winner.name || winnerID;

        lottoData.data.pool = [];

        await saveTable("userData", [winner, lottoData]);
        await message.react("🎊", event);
        return sock.sendMessage(threadID, {
          text: panel("Lottery / Draw result", [`WINNER   ${clean(winnerName)}`, `PRIZE    ${prize.toLocaleString()} points`, "The pool has reset for the next round."])
        });
      }

    } catch (error) {
      await sock.sendMessage(threadID, { text: "⚠️ Something went wrong. Please try again." });
    }
  }
};
