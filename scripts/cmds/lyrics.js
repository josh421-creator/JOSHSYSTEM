import { panel } from "../../utils/menu.js";
import axios from "axios";

export default {
    config: {
        name: "lyrics",
        cooldown: 5,
        aliase: ["lyric"],
        description: "🎶 Fetch lyrics for any song.",
        category: "entertainment",
        usage: "!lyrics <song name>"
    },

    async onRun({ sock, event, args }) {
        const chatId = event.key.remoteJid;
        const query = args.join(" ").trim();

        if (!query) {
            return await sock.sendMessage(chatId, {
                text: panel("🎶 Lyrics / Search", [
                    "!lyrics <song name>",
                    "Example: !lyrics Never Gonna Give You Up"
                ])
            }, { quoted: event });
        }

        try {
            await sock.sendMessage(chatId, { react: { text: "🔍", key: event.key } });

            const res = await axios.get(
                `https://api.popcat.xyz/lyrics?song=${encodeURIComponent(query)}`,
                { timeout: 15000 }
            );

            // PopCat v1 shape: { title, artist, image, lyrics }
            // PopCat v2 wraps inside .message
            const payload = res.data?.message ?? res.data;

            if (res.data?.error || !payload?.lyrics) {
                return await sock.sendMessage(chatId, {
                    text: "❌ No lyrics found for that song. Try a different title or artist name."
                }, { quoted: event });
            }

            const { title = query, artist = "Unknown", image, lyrics, url } = payload;

            const finalLyrics =
                lyrics.length > 3900
                    ? lyrics.substring(0, 3900) + "\n\n…[Truncated]"
                    : lyrics;

            const msg =
                `🎶 *${title.toUpperCase()}*\n` +
                `👤 *Artist:* ${artist}\n` +
                `────────────────────\n\n` +
                finalLyrics;

            await sock.sendMessage(chatId, {
                text: msg,
                contextInfo: image ? {
                    externalAdReply: {
                        title,
                        body: artist,
                        thumbnailUrl: image,
                        sourceUrl: url || "",
                        mediaType: 1,
                        renderLargerThumbnail: true,
                        showAdAttribution: false
                    }
                } : undefined
            }, { quoted: event });

            await sock.sendMessage(chatId, { react: { text: "✅", key: event.key } });

        } catch (error) {
            console.error("[lyrics] error:", error.message);
            await sock.sendMessage(chatId, {
                text: "❌ Failed to fetch lyrics. The service may be down — try again shortly."
            }, { quoted: event });
        }
    }
};
