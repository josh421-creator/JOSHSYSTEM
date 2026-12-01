import { panel, clean } from "../../utils/menu.js";
import { generateGroqImage } from "../../utils/groq-image.js";

export default {
    config: {
        name: "imagine",
        maintainer: "Josh",
        version: "3.0",
        description: "🎨 Create an illustration with Groq and render it locally.",
        usage: "!imagine <your prompt>",
        aliases: ["texttoimage", "gen", "generate"],
        role: 0,
        category: "ai-image-gen"
    },

    async onRun({ message, args, sock, event }) {
        if (!args?.length) {
            return message.reply(
                "🎨 *AI Illustration*\n\n" +
                "Usage: `!imagine <your prompt>`\n\n" +
                "Examples:\n" +
                "• `!imagine African sunset over a city skyline`\n" +
                "• `!imagine futuristic cyberpunk city at night`\n" +
                "• `!imagine cute cartoon robot chef`"
            );
        }

        const prompt = args.join(" ").trim().slice(0, 600);
        await message.reply("🎨 Asking Groq to draw a vector illustration…");
        try {
            const { buffer } = await generateGroqImage(prompt);
            await sock.sendMessage(
                event.key.remoteJid,
                {
                    image: buffer,
                    mimetype: "image/png",
                    caption: panel("🎨 Illustration · Ready", [
                        "📝 PROMPT  " + clean(prompt),
                        "🤖 ENGINE  Groq (SVG), rendered locally"
                    ])
                },
                { quoted: event }
            );
        } catch (error) {
            console.error("[imagine] Groq illustration failed:", error.message);
            await message.reply("❌ Groq image generation failed. Check GROQ_API_KEY or try a shorter prompt.");
        }
    }
};
