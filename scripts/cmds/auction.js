import { panel, clean } from "../../utils/menu.js";
export default {
  config: {
    name: 'auction',
    description: 'Start or bid in an auction',
    role: 0,
    category: "economy",
    maintainer: "Josh",
    usage: "!auction [start <item> <min_bid> | bid <amount> | end]"
  },

  async onRun({ sock, event, threadID, message, getUserData, saveTable, senderID, args }) {
    const systemID = 'AUCTION_SYSTEM';
    const subCommand = args[0]?.toLowerCase();

    try {
      const user = await getUserData(senderID);
      const auctionData = await getUserData(systemID);

      if (subCommand === 'start') {
        if (auctionData.data.active) return message.reply("An auction is already running!");

        const item = args[1];
        const minBid = parseInt(args[2]);

        if (!item || isNaN(minBid)) return message.reply("Usage: !auction start <item> <min_bid>");

        auctionData.data = {
          active: true,
          item: item,
          currentBid: minBid,
          highestBidder: null,
          highestBidderName: 'None',
          starter: senderID
        };

        await saveTable("userData", [auctionData]);
        return sock.sendMessage(threadID, {
          text: panel("Auction / Open", [`ASSET    ${clean(item)}`, `MINIMUM  ${minBid.toLocaleString()} points`, "", "Bid: !auction bid <amount>"], "Josh System · Economy")
        }, { quoted: event });
      }

      if (subCommand === 'bid') {
        if (!auctionData.data.active) return message.reply("No active auction.");

        const bidAmount = parseInt(args[1]);
        if (isNaN(bidAmount) || bidAmount <= auctionData.data.currentBid) {
          return message.reply(`Bid must be higher than ${auctionData.data.currentBid.toLocaleString()} pts.`);
        }

        if (user.money < bidAmount) return message.reply("You don't have enough points.");

        auctionData.data.currentBid = bidAmount;
        auctionData.data.highestBidder = senderID;
        auctionData.data.highestBidderName = user.name || senderID;

        await saveTable("userData", [auctionData]);
        await message.react("🔨", event);
        return sock.sendMessage(threadID, {
          text: panel("Auction / Bid accepted", [`BIDDER   ${clean(auctionData.data.highestBidderName)}`, `AMOUNT   ${bidAmount.toLocaleString()} points`])
        });
      }

      if (subCommand === 'end') {
        if (!auctionData.data.active) return message.reply("No active auction.");
        if (senderID !== auctionData.data.starter) return message.reply("Only the starter can end the auction.");

        const winnerID = auctionData.data.highestBidder;
        const finalPrice = auctionData.data.currentBid;
        const item = auctionData.data.item;

        if (!winnerID) {
          auctionData.data = { active: false };
          await saveTable("userData", [auctionData]);
          return message.reply("Auction ended with no bidders.");
        }

        const winner = await getUserData(winnerID);
        winner.money -= finalPrice;
        winner.data.inventory = winner.data.inventory || [];
        winner.data.inventory.push(item);

        auctionData.data = { active: false };

        await saveTable("userData", [winner, auctionData]);
        await message.react("🎊", event);
        return sock.sendMessage(threadID, {
          text: panel("Auction / Closed", [`ASSET    ${clean(item)}`, `WINNER   ${clean(winner.name || winnerID)}`, `SETTLED  ${finalPrice.toLocaleString()} points`, "The item is now in the winner’s inventory."])
        });
      }

      if (!subCommand) {
        if (!auctionData.data.active) return message.reply(panel("Auction / Controls", ["STATE    No active auction", "", "!auction start <item> <minimum_bid>", "!auction bid <amount>", "!auction end"]));
        return sock.sendMessage(threadID, {
          text: panel("Auction / Live", [`ASSET    ${clean(auctionData.data.item)}`, `BID      ${auctionData.data.currentBid.toLocaleString()} points`, `LEADER   ${clean(auctionData.data.highestBidderName)}`, "", "!auction bid <amount> · !auction end"])
        });
      }

    } catch (error) {
      await sock.sendMessage(threadID, { text: "⚠️ Something went wrong. Please try again." });
    }
  }
};
