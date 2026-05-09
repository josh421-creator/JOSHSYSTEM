import fs from "fs-extra";

export default {
    config: {
        name: "addadmin",
        description: "Add a user to the Super Admin list.",
        usage: "addadmin <@user or reply>",
        category: "owner",
        role: 3
    },
    async onRun({ sock, event, message, args }) {
        try {
            const configPath = new URL("../../config.json", import.meta.url);
            const config = await fs.readJson(configPath);
            const threadID = event.key.remoteJid;

            let targetRaw;
            const context = event.message?.extendedTextMessage?.contextInfo;

            if (context?.participant) {
                targetRaw = context.participant;
            } else if (context?.mentionedJid?.[0]) {
                targetRaw = context.mentionedJid[0];
            } else if (args[0]) {
                targetRaw = args[0];
            }

            if (!targetRaw) return message.reply("⚠️ Tag a user or reply to their message to make them an admin.");

            const pureId = targetRaw.replace("@lid", "").split(":")[0].split("@")[0];

            if (config.admins.includes(pureId)) {
                return message.reply("❌ This user is already a Super Admin.");
            }

            config.admins.push(pureId);
            await fs.writeJson(configPath, config, { spaces: 2 });
            
            if (global.client?.config) {
                global.client.config.admins = config.admins;
            }

            return await sock.sendMessage(
                threadID,
                {
                    text: `✅ @${pureId} has been successfully granted Super Admin privileges! They can now use cmd, eval, block, and broadcast commands.`,
                    mentions: [pureId + "@s.whatsapp.net", pureId + "@lid"]
                },
                { quoted: event }
            );

        } catch (error) {
            console.error(error);
            return message.reply(`❌ Error: ${error.message}`);
        }
    }
};
