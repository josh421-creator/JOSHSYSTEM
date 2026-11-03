import { panel, clean } from "../../utils/menu.js";
import axios from "axios";

// Pollinations.AI — completely free, no key needed
const POLLINATIONS_URL = "https://image.pollinations.ai/prompt/";

export default {
    config: {
        name: "imagine",
        maintainer: "Josh",
        version: "2.0",
        description: "🎨 Generate an image from a text prompt (free AI).",
        usage: "!imagine <your prompt>",
        aliase: ["texttoimage", "gen", "generate"],
        role: 0,
        category: "ai-image-gen"
    },

    onRun: async function ({ message, args, sock, event }) {
        if (!args || args.length === 0) {
            return await message.reply(
                "🎨 *AI Image Generator*\n\n" +
                "Usage: `!imagine <your prompt>`\n\n" +
                "Examples:\n" +
                "• `!imagine African sunset over Lagos skyline`\n" +
                "• `!imagine futuristic cyberpunk city at night`\n" +
                "• `!imagine cute cartoon robot chef`"
            );
        }

        const prompt = args.join(" ").trim();
        await message.reply("🎨 Generating your image… this takes about 10 seconds.");

        // Pollinations encodes the prompt in the URL path
        const seed = Math.floor(Math.random() * 1000000);
        const imageUrl =
            POLLINATIONS_URL +
            encodeURIComponent(prompt) +
            `?width=1024&height=1024&seed=${seed}&nologo=true&enhance=true`;

        try {
            const response = await axios.get(imageUrl, {
                responseType: "arraybuffer",
                timeout: 60000,
                headers: { "User-Agent": "JoshSystem/2.0" }
            });

            const buffer = Buffer.from(response.data);

            if (buffer.length < 5000) {
                throw new Error("Received an empty or invalid image");
            }

            await sock.sendMessage(
                event.key.remoteJid,
                {
                    image: buffer,
                    mimetype: "image/jpeg",
                    caption: panel("🎨 Image · Render Complete", [
                        `📝 PROMPT  ${clean(prompt)}`,
                        `🌱 SEED    ${seed}`,
                        `🤖 ENGINE  Pollinations AI (free)`
                    ])
                },
                { quoted: event }
            );
        } catch (error) {
            console.error("[imagine] error:", error.message);
            await message.reply(
                "❌ Image generation failed.\n" +
                "The AI service might be busy. Try again in a moment with a shorter prompt."
            );
        }
    }
};
