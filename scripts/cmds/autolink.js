import { panel } from "../../utils/menu.js";
import fs from "fs-extra";
import path from "path";
import { getMedia, safeUnlink, acquireSlot, releaseSlot, failureText } from "../../utils/mediadl.js";

console.log("[autolink] v7 loaded");

const CACHE_DIR = path.join(process.cwd(), "cache");
const GROUP_SETTINGS_FILE = path.join(CACHE_DIR, "group_download_settings.json");

const HOURLY_LIMIT = 25;
const MAX_MB = 100;
const VIDEO_MAX_MB = 50; // above this it is sent as a file
const MAX_BYTES = MAX_MB * 1024 * 1024;
const VIDEO_MAX_BYTES = VIDEO_MAX_MB * 1024 * 1024;
const MAX_LINKS_PER_MESSAGE = 3;

const userDownloadLimits = new Map();
const handled = new Map(); // stops the same message being downloaded twice

const PLATFORM_HOSTS = {
    youtube: ["youtube.com", "youtu.be"],
    facebook: ["facebook.com", "fb.watch", "fb.com"],
    instagram: ["instagram.com", "instagr.am"],
    tiktok: ["tiktok.com"],
    twitter: ["twitter.com", "x.com"]
};

function loadGroupSettings() {
    try {
        if (fs.existsSync(GROUP_SETTINGS_FILE)) return JSON.parse(fs.readFileSync(GROUP_SETTINGS_FILE, "utf8"));
    } catch (error) {}
    return {};
}

function saveGroupSettings(settings) {
    fs.ensureDirSync(CACHE_DIR);
    fs.writeFileSync(GROUP_SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

function checkRateLimit(userId) {
    const now = Date.now();
    const userLimit = userDownloadLimits.get(userId) || { count: 0, timestamp: now };

    if (now - userLimit.timestamp > 3600000) {
        userDownloadLimits.set(userId, { count: 1, timestamp: now });
        return true;
    }
    if (userLimit.count >= HOURLY_LIMIT) return false;

    userLimit.count++;
    userDownloadLimits.set(userId, userLimit);
    return true;
}

function platformOf(urlString) {
    try {
        const host = new URL(urlString).hostname.toLowerCase();
        for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS)) {
            if (hosts.some(h => host === h || host.endsWith("." + h))) return platform;
        }
    } catch (error) {}
    return null;
}

// Finds supported links anywhere in a piece of text
function extractUrls(text) {
    const found = new Map();
    for (let token of String(text || "").split(/\s+/)) {
        token = token.replace(/^[<(\[{"'\u201C\u2018]+|[>)\]}"'\u201D\u2019.,;!?]+$/g, "");
        if (!token) continue;
        const candidate = /^https?:\/\//i.test(token) ? token : "https://" + token;
        const platform = platformOf(candidate);
        if (platform && !found.has(candidate)) found.set(candidate, platform);
    }
    return [...found].map(([url, platform]) => ({ url, platform }));
}

// WhatsApp sometimes wraps messages (disappearing chats, view once, edits)
function unwrap(message) {
    let current = message;
    for (let i = 0; i < 4 && current; i++) {
        const inner =
            current.ephemeralMessage?.message ||
            current.viewOnceMessage?.message ||
            current.viewOnceMessageV2?.message ||
            current.documentWithCaptionMessage?.message ||
            current.editedMessage?.message;
        if (!inner) break;
        current = inner;
    }
    return current;
}

function getContextInfo(event) {
    const message = unwrap(event?.message);
    if (!message) return null;
    for (const value of Object.values(message)) {
        if (value && typeof value === "object" && value.contextInfo) return value.contextInfo;
    }
    return null;
}

function getQuotedText(event) {
    const quoted = unwrap(getContextInfo(event)?.quotedMessage);
    if (!quoted) return "";
    return (
        quoted.conversation ||
        quoted.extendedTextMessage?.text ||
        quoted.imageMessage?.caption ||
        quoted.videoMessage?.caption ||
        quoted.documentMessage?.caption ||
        ""
    );
}

function react(message, emoji, event) {
    try {
        const result = message.react?.(emoji, event);
        if (result?.catch) result.catch(() => {});
    } catch (error) {}
}

function markHandled(key) {
    const now = Date.now();
    for (const [k, time] of handled) if (now - time > 300000) handled.delete(k);
    if (handled.has(key)) return false;
    handled.set(key, now);
    return true;
}

async function processUrls({ sock, message, event, threadID, senderID, urls }) {
    const messageId = event?.key?.id || String(Date.now());
    const fresh = urls.filter(({ url }) => markHandled(`${threadID}:${messageId}:${url}`));
    if (fresh.length === 0) return;

    if (!checkRateLimit(senderID)) {
        const resetTime = new Date(Date.now() + 3600000).toLocaleTimeString();
        return message.reply(`⚠️ Download limit reached.\n➤ Limit: ${HOURLY_LIMIT} downloads per hour\n➤ Try again after: ${resetTime}`);
    }

    for (const { url, platform } of fresh.slice(0, MAX_LINKS_PER_MESSAGE)) {
        if (!acquireSlot()) {
            await message.reply("⏳ The bot is busy with other downloads. Try again in a minute.");
            break;
        }

        let videoPath = null;
        try {
            react(message, "⏳", event);

            const media = await getMedia({ url, kind: "video", platform, maxBytes: MAX_BYTES });
            videoPath = media.file;

            const sizeMb = (media.size / (1024 * 1024)).toFixed(1);
            const caption =
                `🎥 Downloaded video\n` +
                `➤ Platform: ${platform.charAt(0).toUpperCase() + platform.slice(1)}\n` +
                `➤ Title: ${String(media.title || "Video").slice(0, 150)}\n` +
                (media.quality ? `➤ Quality: ${media.quality}\n` : "") +
                `➤ Size: ${sizeMb} MB\n` +
                `➤ Original: ${url}`;

            if (media.size <= VIDEO_MAX_BYTES && media.ext === "mp4") {
                await sock.sendMessage(threadID, { video: { url: videoPath }, mimetype: "video/mp4", caption }, { quoted: event });
            } else {
                await sock.sendMessage(
                    threadID,
                    { document: { url: videoPath }, mimetype: media.mime || "video/mp4", fileName: `${platform}_video.${media.ext || "mp4"}`, caption },
                    { quoted: event }
                );
            }
            react(message, "✅", event);
        } catch (error) {
            console.error(`[autolink] download error for ${url}:`, error.message);
            react(message, "❌", event);

            const hint = platform === "youtube" ? "\n💡 For YouTube, try !ytb -v <link> as well." : "";
            await message.reply(
                failureText(
                    { sock, event, senderID },
                    error,
                    `❌ Couldn't download that ${platform} link.\n` +
                        `💡 It may be private, expired, too big (over ${MAX_MB} MB), or the download service may be busy.` +
                        hint
                )
            );
        } finally {
            releaseSlot();
            safeUnlink(videoPath);
        }
    }
}

export default {
    config: {
        name: "autolink",
        version: "7.0",
        maintainer: "Josh",
        countDown: 5,
        cooldown: 5,
        aliase: ["dl", "download"],
        role: 0,
        category: "media",
        usage: "autolink <link> | reply to a link with autolink | autolink on|off|status"
    },

    onRun: async function (context) {
        const { args, message, event, sock, threadID, senderID } = context;
        const settings = loadGroupSettings();
        const sub = args[0] ? args[0].toLowerCase() : "";

        if (sub === "status") {
            const limits = userDownloadLimits.get(senderID) || { count: 0 };
            return message.reply(
                panel("Media / Autolink status", [
                    `AUTO MODE ${settings[threadID] ? "ON" : "OFF"}`,
                    `USAGE     ${limits.count}/${HOURLY_LIMIT} downloads this hour`,
                    `LIMIT     ${MAX_MB} MB per video`,
                    `PLATFORMS ${Object.keys(PLATFORM_HOSTS).join(", ")}`
                ])
            );
        }

        if (sub === "on" || sub === "off") {
            settings[threadID] = sub === "on";
            saveGroupSettings(settings);
            return message.reply(
                panel("Media / Autolink policy", [
                    `AUTO MODE ${sub.toUpperCase()}`,
                    "SCOPE     This chat",
                    "Manual downloads with !autolink <link> always work."
                ])
            );
        }

        const typed = extractUrls(args.join(" "));
        const quotedText = getQuotedText(event);
        const urls = typed.length ? typed : extractUrls(quotedText);

        if (urls.length === 0) {
            return message.reply(
                panel("Media / Autolink", [
                    "!autolink <link> · Download a video",
                    "Reply to the message with the link, then send !autolink",
                    "!autolink on · !autolink off · !autolink status",
                    "",
                    "PLATFORMS " + Object.keys(PLATFORM_HOSTS).join(", "),
                    `LIMIT     ${MAX_MB} MB per video`
                ])
            );
        }

        return processUrls({ sock, message, event, threadID, senderID, urls });
    },

    // Runs for normal chat messages (the handler now passes them through).
    onChat: async function ({ sock, message, event, senderID, threadID, args }) {
        const settings = loadGroupSettings();
        if (!settings[threadID]) return;

        const text = Array.isArray(args) ? args.join(" ") : String(args || "");
        if (text.startsWith("!")) return;
        const urls = extractUrls(text);
        if (urls.length === 0) return;

        return processUrls({ sock, message, event, threadID, senderID, urls });
    }
};