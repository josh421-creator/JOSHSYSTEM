import { panel } from "../../utils/menu.js";
import axios from "axios";

console.log("[lyrics] v3 loaded");

const UA = "JoshSystemBot/1.0 (WhatsApp bot)";

// "Artist - Title" or "Title by Artist"
function splitQuery(query) {
    const dash = query.split(/\s+[-–—]\s+/);
    if (dash.length >= 2) return { first: dash[0].trim(), second: dash.slice(1).join(" ").trim() };
    const by = query.match(/^(.+?)\s+by\s+(.+)$/i);
    if (by) return { first: by[2].trim(), second: by[1].trim() };
    return null;
}

// LRCLIB: free, no key
async function fromLrclib(query) {
    const { data } = await axios.get("https://lrclib.net/api/search", {
        params: { q: query },
        timeout: 15000,
        headers: { "User-Agent": UA }
    });
    const hit = (Array.isArray(data) ? data : []).find(
        t => t && !t.instrumental && typeof t.plainLyrics === "string" && t.plainLyrics.trim()
    );
    if (!hit) return null;
    return { title: hit.trackName, artist: hit.artistName, lyrics: hit.plainLyrics.trim() };
}

// lyrics.ovh needs artist and title, so it is tried in both orders
async function fromLyricsOvh(query) {
    const parts = splitQuery(query);
    if (!parts) return null;

    const tryPair = async (artist, title) => {
        try {
            const { data } = await axios.get(
                `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`,
                { timeout: 15000, headers: { "User-Agent": UA } }
            );
            return data?.lyrics ? { title, artist, lyrics: String(data.lyrics).trim() } : null;
        } catch (error) {
            return null;
        }
    };

    return (await tryPair(parts.first, parts.second)) || (await tryPair(parts.second, parts.first));
}

// Old source, kept as the last backup
async function fromPopcat(query) {
    const res = await axios.get(`https://api.popcat.xyz/lyrics?song=${encodeURIComponent(query)}`, {
        timeout: 15000,
        headers: { "User-Agent": UA }
    });
    const payload = res.data?.message ?? res.data;
    if (res.data?.error || !payload?.lyrics) return null;
    return { title: payload.title || query, artist: payload.artist || "Unknown", lyrics: String(payload.lyrics).trim() };
}

async function findLyrics(query) {
    const sources = [
        ["lrclib", fromLrclib],
        ["lyrics.ovh", fromLyricsOvh],
        ["popcat", fromPopcat]
    ];
    for (const [name, run] of sources) {
        try {
            const result = await run(query);
            if (result?.lyrics) {
                console.log(`[lyrics] ${name} found it`);
                return result;
            }
            console.log(`[lyrics] ${name} had no match`);
        } catch (error) {
            console.error(`[lyrics] ${name} failed:`, error.response?.status || "", error.message);
        }
    }
    return null;
}

async function reactTo(sock, chatId, event, emoji) {
    try {
        await sock.sendMessage(chatId, { react: { text: emoji, key: event.key } });
    } catch (error) {}
}

export default {
    config: {
        name: "lyrics",
        cooldown: 5,
        aliase: ["lyric"],
        description: "🎶 Fetch lyrics for any song.",
        role: 0,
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
                    "Example: !lyrics burna boy last last",
                    "Tip: !lyrics artist - title is the most accurate"
                ])
            }, { quoted: event });
        }

        try {
            await reactTo(sock, chatId, event, "🔍");

            const found = await findLyrics(query);
            if (!found) {
                return await sock.sendMessage(chatId, { text: "❌ No lyrics found for that song. Try the format: artist - title" }, { quoted: event });
            }

            const { title, artist, lyrics } = found;
            const finalLyrics = lyrics.length > 3900 ? lyrics.substring(0, 3900) + "\n\n…[Truncated]" : lyrics;

            await sock.sendMessage(chatId, {
                text: `🎶 *${String(title).toUpperCase()}*\n👤 *Artist:* ${artist}\n────────────────────\n\n` + finalLyrics
            }, { quoted: event });

            await reactTo(sock, chatId, event, "✅");
        } catch (error) {
            console.error("[lyrics] error:", error.message);
            await sock.sendMessage(chatId, { text: "❌ Failed to fetch lyrics. The services may be down. Try again shortly." }, { quoted: event });
        }
    }
};