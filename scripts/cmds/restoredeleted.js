import { listDeleted, sendRecoveredMessage } from "../../utils/deleted-messages.js";
import { normalizeId } from "../../utils/access.js";

export default {
    config: {
        name: "restoredeleted",
        aliases: ["restoredeletedmessages"],
        description: "Re-send the last ten messages deleted in this group",
        usage: "!restoredeleted",
        category: "anti",
        role: 2,
        cooldown: 10
    },

    async onRun({ sock, threadID, message }) {
        const account = normalizeId(sock.user.id);
        const entries = listDeleted(account, threadID, 10);
        if (!entries.length) {
            return message.reply("There are no retained deletions for this group. Recovery stores only the latest 10 deletions for up to 24 hours while !antidelete is on.");
        }
        await message.reply("Restoring " + entries.length + " recent deletion(s).");
        for (const entry of entries) {
            await sendRecoveredMessage(sock, threadID, entry);
        }
    }
};
