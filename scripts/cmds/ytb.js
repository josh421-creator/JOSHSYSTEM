import { panel, clean } from "../../utils/menu.js";
import {
    getVideoId, findVideo, searchVideos, getMedia, safeUnlink, acquireSlot, releaseSlot, failureText, isPlayableAudio
} from "../../utils/mediadl.js";

console.log("[ytb] v3 loaded");

const AUDIO_MAX = 50 * 1024 * 1024;
const VIDEO_MAX = 100 * 1024 * 1024;
const VIDEO_AS_VIDEO_MAX = 50 * 1024 * 1024;

async function downloadAndSend(ctx, url, type, chatId, quotedEvent) {
    const { sock } = ctx;

    if (!acquireSlot()) {
        return await sock.sendMessage(chatId, { text: "⏳ I'm busy with other downloads. Try again in a minute." }, { quoted: quotedEvent });
    }

    let filePath = null;
    try {
        await sock.sendMessage(chatId, { text: `📥 Preparing your ${type}...\nPlease wait.` }, { quoted: quotedEvent });

        const info = await findVideo(url);
        const title = String(info?.title || "YouTube");
        const media = await getMedia({
            url: info?.url || url, kind: type, platform: "youtube",
            maxBytes: type === "audio" ? AUDIO_MAX : VIDEO_MAX
        });
        filePath = media.file;

        const safeTitle = title.replace(/[<>:"\/\\|?*\x00-\x1F]/g, "").slice(0, 40) || "download";
        const fileName = `${safeTitle}.${media.ext}`;

        if (type === "audio") {
            if (isPlayableAudio(media.ext)) {
                try {
                    await sock.sendMessage(chatId, { audio: { url: filePath }, mimetype: media.mime, fileName, ptt: false }, { quoted: quotedEvent });
                } catch (error) {
                    console.error("[ytb] audio send failed, sending as a file:", error.message);
                    await sock.sendMessage(chatId, { document: { url: filePath }, mimetype: media.mime, fileName }, { quoted: quotedEvent });
                }
            } else {
                await sock.sendMessage(chatId, { document: { url: filePath }, mimetype: media.mime, fileName }, { quoted: quotedEvent });
            }
        } else if (media.size <= VIDEO_AS_VIDEO_MAX && media.ext === "mp4") {
            await sock.sendMessage(chatId, { video: { url: filePath }, mimetype: "video/mp4", fileName, caption: `📺 _${title}_` }, { quoted: quotedEvent });
        } else {
            await sock.sendMessage(chatId, { document: { url: filePath }, mimetype: media.mime || "video/mp4", fileName, caption: `📺 _${title}_` }, { quoted: quotedEvent });
        }
    } catch (error) {
        console.error("[ytb] error:", error.message);
        await sock.sendMessage(chatId, { text: failureText(ctx, error, "❌ Couldn't complete the download. Please try again.") }, { quoted: quotedEvent });
    } finally {
        releaseSlot();
        safeUnlink(filePath);
    }
}

export default {
    config: {
        name: "ytb",
        cooldown: 10,
        aliase: ["youtube", "y", "yt"],
        description: "Download YouTube Audio or Video via Search or URL",
        role: 0,
        category: "media",
        usage: "ytb -a|-v <query or url>"
    },

    async onRun(context) {
        const { sock, event } = context;
        const args = [...(context.args || [])];
        const chatId = event.key.remoteJid;

        const quotedMessage = event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const quotedText = quotedMessage?.conversation || quotedMessage?.extendedTextMessage?.text || "";

        if (quotedText && (args.length === 0 || (args.length === 1 && ["-v", "-a", "audio", "video"].includes(args[0].toLowerCase())))) {
            if (args.length === 0) args.push("-v");
            args.push(...quotedText.trim().split(/\s+/));
        }

        if (args.length === 0) {
            return await sock.sendMessage(chatId, {
                text: panel("Media / YouTube", [
                    "!ytb -a <song name or URL> · Audio",
                    "!ytb -v <video name or URL> · Video",
                    "Search results use numbered !replies."
                ])
            }, { quoted: event });
        }

        let type = "video";
        const first = args[0].toLowerCase();
        if (["audio", "-a"].includes(first)) { type = "audio"; args.shift(); }
        else if (["video", "-v"].includes(first)) { type = "video"; args.shift(); }
        else if (!/^https?:\/\//i.test(args[0])) {
            return await sock.sendMessage(chatId, { text: "⚠️ Please use -a for audio or -v for video first.\nExample: !ytb -a burna boy last last" }, { quoted: event });
        }

        const query = args.join(" ").trim();
        if (!query) return await sock.sendMessage(chatId, { text: "Please provide a URL or search term." }, { quoted: event });

        if (/^https?:\/\//i.test(query)) {
            if (!getVideoId(query)) return await sock.sendMessage(chatId, { text: "⚠️ That doesn't look like a YouTube link." }, { quoted: event });
            return await downloadAndSend(context, query, type, chatId, event);
        }

        try {
            await sock.sendMessage(chatId, { text: `🔍 Searching YouTube for: *${query}*...` }, { quoted: event });

            const videos = await searchVideos(query, 5);
            if (videos.length === 0) return await sock.sendMessage(chatId, { text: `No results found for "${query}".` }, { quoted: event });

            const listMsg = panel("Media / Search results", [
                `FORMAT   ${type.toUpperCase()}`,
                `QUERY    ${clean(query)}`,
                "",
                ...videos.flatMap((v, i) => [
                    `${String(i + 1).padStart(2, "0")}  ${clean(v.title)}`,
                    `DURATION ${v.timestamp} · ${clean(v.author)}`,
                    ""
                ]),
                `Reply to this menu with !1–!${videos.length} to download.`
            ], "Josh System · Media console");

            const sentMsg = await sock.sendMessage(chatId, { text: listMsg }, { quoted: event });
            global.client.replies.set(sentMsg.key.id, { id: sentMsg.key.id, commandName: "ytb", videos, type });
        } catch (error) {
            console.error("[ytb] search failed:", error.message);
            await sock.sendMessage(chatId, { text: failureText(context, error, "❌ Search failed. Try sending a YouTube link instead.") }, { quoted: event });
        }
    },

    onReply: async ctx => {
        const { sock, event, args, data, threadID } = ctx;
        const { videos, type } = data;
        const body = Array.isArray(args) ? args[0] : args;
        const choice = parseInt(String(body || "").replace(/^!/, "").trim());

        if (isNaN(choice) || choice < 1 || choice > videos.length) {
            return await sock.sendMessage(threadID, { text: "❌ Invalid choice." }, { quoted: event });
        }
        await downloadAndSend(ctx, videos[choice - 1].url, type, threadID, event);
    }
};