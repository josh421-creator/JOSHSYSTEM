import Cerebras from "@cerebras/cerebras_cloud_sdk";

export default {
    config: {
        name: "roast",
        cooldown: 5,
        aliase: ["burn", "insult"],
        description: "Fetch a witty AI roast and tag the target correctly.",
        category: "fun",
        usage: "!roast [@tag]"
    },

    onRun: async function ({ sock, event, args, senderID }) {
        const threadID = event.key.remoteJid;
        const mention =
            event.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];

        const targetID = mention || senderID;
        const targetName = `@${targetID.split("@")[0]}`;

        try {
            const client = new Cerebras({
                apiKey: process.env.CEREBRAS_API_KEY
            });

            const response = await client.chat.completions.create({
                messages: [
                    {
                        role: "system",
                        content:
                            "You are a witty but friendly assistant. Provide a lighthearted, funny, and 'normal' roast that is not a mean-spirited insult. Keep it playful and clever, but never aggressive or genuinely hurtful. Tag of the target will be provided, but do not include it in the roast itself, it will be added by the bot."
                    },
                    {
                        role: "user",
                        content: `Roast this person briefly and wittily.`
                    }
                ],
                model: "llama3.1-70b"
            });

            const roast = response.choices[0].message.content.trim();

            await sock.sendMessage(
                threadID,
                {
                    text: `🔥 ${targetName}, ${roast}`,
                    mentions: [targetID]
                },
                { quoted: event }
            );
        } catch (error) {
            console.error("AI Roast Error:", error);
            await sock.sendMessage(
                threadID,
                {
                    text: `🔥 ${targetName}, I'd roast you, but my AI circuits are feeling too kind today. (Error: ${error.message})`,
                    mentions: [targetID]
                },
                { quoted: event }
            );
        }
    }
};
