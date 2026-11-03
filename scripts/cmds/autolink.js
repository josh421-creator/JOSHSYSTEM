import { panel } from "../../utils/menu.js";
import axios from "axios";
import fs from "fs-extra";
import path from "path";

const CACHE_DIR = path.join(process.cwd(), "cache");
const TMP_DIR = path.join(CACHE_DIR, "tmp");
const GROUP_SETTINGS_FILE = path.join(CACHE_DIR, "group_download_settings.json");

const HOURLY_LIMIT = 25;
const MAX_MB = 100; // biggest file the bot will download
const VIDEO_MAX_MB = 50; // above this it sends the video as a file
const MAX_BYTES = MAX_MB * 1024 * 1024;
const VIDEO_MAX_BYTES = VIDEO_MAX_MB * 1024 * 1024;
const MAX_LINKS_PER_MESSAGE = 3;
const MAX_ACTIVE_DOWNLOADS = 2;

const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const downloadQueue = new Map();
const userDownloadLimits = new Map();
const handled = new Map(); // stops the same message being downloaded twice
let activeDownloads = 0;

const PLATFORM_HOSTS = {
    youtube: ["youtube.com", "youtu.be"],
    facebook: ["facebook.com", "fb.watch", "fb.com"],
    instagram: ["instagram.com", "instagr.am"],
    tiktok: ["tiktok.com"],
    twitter: ["twitter.com", "x.com"]
};

/* ------------------------------------------------------------------ */
/*  Settings (auto mode on/off per chat)                               */
/* ------------------------------------------------------------------ */
function loadGroupSettings() {
    try {
        if (fs.existsSync(GROUP_SETTINGS_FILE)) {
            return JSON.parse(fs.readFileSync(GROUP_SETTINGS_FILE, "utf8"));
        }
    } catch (error) {}
    return {};
}

function saveGroupSettings(settings) {
    fs.ensureDirSync(CACHE_DIR);
    fs.writeFileSync(GROUP_SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
function checkRateLimit(userId) {
    const now = Date.now();
    const userLimit = userDownloadLimits.get(userId) || {
        count: 0,
        timestamp: now
    };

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
            if (hosts.some(h => host === h || host.endsWith("." + h))) {
                return platform;
            }
        }
    } catch (error) {}
    return null;
}

// Finds supported links anywhere in a piece of text
function extractUrls(text) {
    const found = new Map();
    for (let token of String(text || "").split(/\s+/)) {
        token = token.replace(/^[<(\[{"'"]+|[>)\]}"'".,;!?]+$/g, "");
        if (!token) continue;
        const candidate = /^https?:\/\//i.test(token)
            ? token
            : "https://" + token;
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
        if (value && typeof value === "object" && value.contextInfo) {
            return value.contextInfo;
        }
    }
    return null;
}

// Text of the message the user replied to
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

function safeUnlink(file) {
    try {
        if (file && fs.existsSync(file)) fs.unlinkSync(file);
    } catch (error) {
        console.error("Cleanup error:", error.message);
    }
}

function markHandled(key) {
    const now = Date.now();
    for (const [k, time] of handled) {
        if (now - time > 300000) handled.delete(k);
    }
    if (handled.has(key)) return false;
    handled.set(key, now);
    return true;
}

/* ------------------------------------------------------------------ */
/*  Download sources                                                   */
/* ------------------------------------------------------------------ */
async function fromTikwm(url) {
    const { data } = await axios.get("https://www.tikwm.com/api/", {
        params: { url, hd: 1 },
        timeout: 30000,
        headers: { "User-Agent": UA }
    });

    if (data?.code !== 0 || !data.data) {
        throw new Error(data?.msg || "TikWM returned no data");
    }

    const d = data.data;
    let link = d.hdplay || d.play;
    if (!link) throw new Error("TikWM returned no video link");
    if (link.startsWith("/")) link = "https://www.tikwm.com" + link;

    return {
        title: d.title || "TikTok video",
        downloadUrl: link,
        quality: d.hdplay ? "HD" : "Standard"
    };
}

async function fromPriyanshi(url) {
    const { data: response } = await axios.get(
        `https://dev-priyanshi.onrender.com/api/alldl?url=${encodeURIComponent(url)}`,
        { timeout: 45000, headers: { "User-Agent": UA } }
    );

    if (!response?.status || !response.data) {
        throw new Error("Invalid API response");
    }

    const data = response.data;
    const downloadUrl = data.high || data.low;
    if (!downloadUrl) throw new Error("No download URL found");

    return {
        title: data.title || "Video",
        downloadUrl,
        quality: data.high ? "High" : "Low"
    };
}

async function getVideoData(url, platform) {
    const providers =
        platform === "tiktok" ? [fromTikwm, fromPriyanshi] : [fromPriyanshi];
    const errors = [];

    for (const provider of providers) {
        try {
            return await provider(url);
        } catch (error) {
            errors.push(`${provider.name}: ${error.message}`);
            console.error(`Autolink ${provider.name} failed:`, error.message);
        }
    }
    throw new Error(errors.join(" | "));
}

async function downloadVideo(downloadUrl) {
    fs.ensureDirSync(TMP_DIR);
    const file = path.join(
        TMP_DIR,
        `video_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`
    );

    try {
        const res = await axios({
            url: downloadUrl,
            method: "GET",
            responseType: "stream",
            timeout: 60000,
            maxRedirects: 5,
            headers: { "User-Agent": UA }
        });

        const type = String(res.headers["content-type"] || "");
        if (type.includes("text/html") || type.includes("application/json")) {
            res.data.destroy();
            throw new Error("Source returned a web page instead of a video");
        }

        const length = Number(res.headers["content-length"] || 0);
        if (length > MAX_BYTES) {
            res.data.destroy();
            throw new Error(`Video is bigger than ${MAX_MB} MB`);
        }

        await new Promise((resolve, reject) => {
            const writer = fs.createWriteStream(file);
            const timer = setTimeout(() => {
                res.data.destroy();
                writer.destroy();
                reject(new Error("Download timeout"));
            }, 300000); // 5 minutes for big files

            res.data.on("error", error => {
                clearTimeout(timer);
                writer.destroy();
                reject(error);
            });
            writer.on("error", error => {
                clearTimeout(timer);
                reject(error);
            });
            writer.on("finish", () => {
                clearTimeout(timer);
                resolve();
            });
            res.data.pipe(writer);
        });

        const size = fs.statSync(file).size;
        if (size < 1000) throw new Error("Downloaded file was empty");
        if (size > MAX_BYTES) throw new Error(`Video is bigger than ${MAX_MB} MB`);

        return file;
    } catch (error) {
        safeUnlink(file);
        throw error;
    }
}

/* ------------------------------------------------------------------ */
/*  Main download flow                                                 */
/* ------------------------------------------------------------------ */
async function processUrls({ sock, message, event, threadID, senderID, urls }) {
    const messageId = event?.key?.id || String(Date.now());
    const fresh = urls.filter(({ url }) =>
        markHandled(`${threadID}:${messageId}:${url}`)
    );
    if (fresh.length === 0) return;

    if (activeDownloads >= MAX_ACTIVE_DOWNLOADS) {
        return message.reply(
            "⏳ The bot is busy with other downloads. Try again in a minute."
        );
    }

    if (!checkRateLimit(senderID)) {
        const resetTime = new Date(Date.now() + 3600000).toLocaleTimeString();
        return message.reply(
            `⚠️ Download limit reached.\n` +
                `➤ Limit: ${HOURLY_LIMIT} downloads per hour\n` +
                `➤ Try again after: ${resetTime}`
        );
    }

    const queue = downloadQueue.get(threadID) || new Set();
    downloadQueue.set(threadID, queue);

    for (const { url, platform } of fresh.slice(0, MAX_LINKS_PER_MESSAGE)) {
        if (queue.has(url)) continue;
        queue.add(url);
        activeDownloads++;

        let videoPath = null;
        try {
            react(message, "⏳", event);

            const videoData = await getVideoData(url, platform);
            videoPath = await downloadVideo(videoData.downloadUrl);

            const size = fs.statSync(videoPath).size;
            const sizeMb = (size / (1024 * 1024)).toFixed(1);

            const caption =
                `🎥 Downloaded video\n` +
                `➤ Platform: ${platform.charAt(0).toUpperCase() + platform.slice(1)}\n` +
                `➤ Title: ${String(videoData.title).slice(0, 150)}\n` +
                `➤ Quality: ${videoData.quality}\n` +
                `➤ Size: ${sizeMb} MB\n` +
                `➤ Original: ${url}`;

            if (size <= VIDEO_MAX_BYTES) {
                await sock.sendMessage(
                    threadID,
                    {
                        video: { url: videoPath },
                        mimetype: "video/mp4",
                        caption
                    },
                    { quoted: event }
                );
            } else {
                // Big videos go out as a file, which WhatsApp handles better
                await sock.sendMessage(
                    threadID,
                    {
                        document: { url: videoPath },
                        mimetype: "video/mp4",
                        fileName: `${platform}_video.mp4`,
                        caption
                    },
                    { quoted: event }
                );
            }

            react(message, "✅", event);
        } catch (error) {
            console.error(`Download error for ${url}:`, error.message);
            react(message, "❌", event);

            const hint =
                platform === "youtube"
                    ? "\n💡 For YouTube, try !ytb as well."
                    : "";

            await message.reply(
                `❌ Couldn't download that ${platform} link.\n` +
                    `➤ ${String(error.message).slice(0, 160)}\n` +
                    `💡 It may be private, expired, too big (over ${MAX_MB} MB), or the download service may be busy.` +
                    hint
            );
        } finally {
            activeDownloads = Math.max(0, activeDownloads - 1);
            queue.delete(url);
            safeUnlink(videoPath);
        }
    }
}

/* ------------------------------------------------------------------ */
/*  Command                                                            */
/* ------------------------------------------------------------------ */
export default {
    config: {
        name: "autolink",
        version: "5.1",
        maintainer: "Josh",
        countDown: 5,
        cooldown: 5,
        aliase: ["dl", "download"],
        role: 0,
        category: "media",
        usage: "autolink <link> | reply to a link with autolink | autolink on|off|status"
    },

    onRun: async function ({ args, message, event, sock, threadID, senderID }) {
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
            // Helps find out why a reply wasn't understood
            console.log(
                "Autolink: no link found. Reply detected:",
                Boolean(getContextInfo(event)?.quotedMessage),
                "| quoted text length:",
                quotedText.length
            );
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

    // Only runs if your handler passes normal chat messages to commands
    onChat: async function ({ sock, message, event, senderID, threadID, args }) {
        const settings = loadGroupSettings();
        if (!settings[threadID]) return;

        const text = Array.isArray(args) ? args.join(" ") : String(args || "");
        const urls = extractUrls(text);
        if (urls.length === 0) return;

        return processUrls({ sock, message, event, threadID, senderID, urls });
    }
};
