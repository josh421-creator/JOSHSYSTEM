import { antiDeleteEnabled, setAntiDelete } from "../../utils/deleted-messages.js";

export default {
    config: {
        name: "antidelete",
        aliases: [],
        description: "Opt this group into temporary deleted-message recovery",
        usage: "!antidelete on|off",
        category: "anti",
        role: 2,
        cooldown: 5
    },

    async onRun({ threadID, args, message }) {
        const action = String(args[0] || "").toLowerCase();
        if (action === "on") {
            setAntiDelete(threadID, true);
            return message.reply([
                "✅ Deleted-message recovery is ON for this group.",
                "For new messages, Josh System may temporarily cache text and eligible media in RAM. A deletion can be re-sent automatically.",
                "The cache keeps up to 10 recent deletions for this group for up to 24 hours. Media is limited to 2 MB per item and 16 MB total across the bot.",
                "Group admins can turn it off with !antidelete off. This setting is visible to the group."
            ].join("\n"));
        }
        if (action === "off") {
            setAntiDelete(threadID, false);
            return message.reply("✅ Deleted-message recovery is OFF. Its cached messages and media for this group were cleared from RAM.");
        }
        return message.reply("Usage: !antidelete on|off. A group admin must enable it in the group.");
    }
};
