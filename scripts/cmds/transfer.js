import { panel, clean } from "../../utils/menu.js";
export default {
  config: {
    name: 'transfer',
    description: 'Transfer points by number, mention or reply',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!transfer <amount> [number or reply]"
  },

  async onRun({ sock, event, threadID, message, getUserData, saveTable, senderID, args }) {
    const amount = parseInt(args[0]);
    const targetID = event.message?.extendedTextMessage?.contextInfo?.participant;

    if (!targetID) return message.reply("Use !transfer <amount> <number>, or reply to the recipient’s message.");
    if (isNaN(amount) || amount <= 0) return message.reply("Please provide a valid amount to transfer.");
    if (targetID === senderID) return message.reply("You cannot transfer points to yourself.");

    try {
      const sender = await getUserData(senderID);
      const receiver = await getUserData(targetID);

      if ((sender.money || 0) < amount) {
        return message.reply(`Insufficient balance. You only have ${sender.money} points.`);
      }

      sender.money -= amount;
      receiver.money = (receiver.money || 0) + amount;

      await saveTable("userData", [sender, receiver]);

      await message.react("💸", event);
      await sock.sendMessage(threadID, {
        text: panel("Transfer / Receipt", [`FROM     ${clean(sender.name || senderID)}`, `TO       ${clean(receiver.name || targetID)}`, `AMOUNT   ${amount.toLocaleString()} points`, "STATE    SETTLED"])
      }, { quoted: event });

    } catch (error) {
      await message.react("❌", event);
      await sock.sendMessage(threadID, { text: "❌ Transfer failed. Please try again later." });
    }
  }
};
