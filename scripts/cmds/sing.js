import fs from "fs-extra";
import path from "path";
import yts from "yt-search";
import { spawn } from "child_process";

console.log("[sing] v6 (yt-dlp only) loaded");

const TMP_DIR = path.join(process.cwd(), "cache", "tmp");
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_ACTIVE = 2; // keeps a 512 MB server safe
let active = 0;

// Where the yt-dlp binary lives. Override with YTDLP_PATH in .env
const DEFAULT_BIN = path.join(
    process.cwd(),
    "bin",
    process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
);
const YTDLP_PATH = process.env.YTDLP_PATH || DEFAULT_BIN;

// Optional: path to a cookies.txt file if YouTube blocks your server
const COOKIES = process.env.YTDLP_COOKIES || "";

// Set SING_DEBUG=1 in .env to show the real error inside WhatsApp
const DEBUG = process.env.SING_DEBUG === "1";

const MIME = {
    m4a: "audio/mp4",
    mp3: "audio/mpeg",
    webm: "audio/webm",
    opus: "audio/ogg; codecs=opus"
};
const PLAYABLE = new Set(["m4a", "mp3"]);

/* ---------------- helpers ---------------- */

async function send(sock, chatId, content, event) {
    try {
        return await sock.sendMessage(chatId, content, { quoted: event });
    } catch (error) {
        console.error("[sing] send with reply failed:", error.message);
        return await sock.sendMessage(chatId, content);
    }
}

function safeUnlink(file) {
    if (!file) return;
    try { fs.unlinkSync(file); } catch (e) {}
}

function getVideoId(text) {
    const match = String(text).match(
        /(?:youtu\.be\/|v=|\/shorts\/|\/embed\/)([\w-]{11})/
    );
    return match ? match[1] : null;
}

async function findVideo(query) {
    const id = getVideoId(query);
    if (id) {
        try {
            const video = await yts({ videoId: id });
            if (video?.url) return video;
        } catch (error) {
            console.error("[sing] videoId lookup failed:", error.message);
        }
    }
    const search = await yts(query);
    return search.videos?.[0] || null;
}

// Turns a yt-dlp error into a short, readable reason
function explainError(stderr, fallback) {
    const text = String(stderr || "");
    if (/confirm you.?re not a bot|sign in to confirm/i.test(text)) {
        return "YouTube is blocking this server (bot check)";
    }
    if (/Video unavailable|Private video|removed/i.test(text)) {
        return "That video is unavailable";
    }
    if (/age|confirm your age/i.test(text)) {
        return "That video is age-restricted";
    }
    if (/larger than max-filesize|File is larger/i.test(text)) {
        return "That song file is too big";
    }
    return fallback;
}

/* ---------------- download with yt-dlp ---------------- */

function downloadAudio(videoUrl) {
    fs.ensureDirSync(TMP_DIR);

    if (!fs.existsSync(YTDLP_PATH)) {
        return Promise.reject(
            new Error("yt-dlp not found at " + YTDLP_PATH + " (install it, see setup steps)")
        );
    }

    const prefix = `sing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const template = path.join(TMP_DIR, `${prefix}.%(ext)s`);

    const args = [
        "-f", "bestaudio[ext=m4a]/bestaudio",
        "--no-playlist",
        "--max-filesize", "50M",
        "--no-warnings",
        "--socket-timeout", "20",
        "-o", template
    ];
    if (COOKIES && fs.existsSync(COOKIES)) {
        args.push("--cookies", COOKIES);
    }
    args.push(videoUrl);

    return new Promise((resolve, reject) => {
        const proc = spawn(YTDLP_PATH, args);

        let stderr = "";
        proc.stderr.on("data", d => { stderr += d.toString(); });

        const timer = setTimeout(() => {
            proc.kill("SIGKILL");
            reject(new Error("yt-dlp timed out"));
        }, 120000);

        proc.on("error", e => {
            clearTimeout(timer);
            reject(new Error("could not start yt-dlp: " + e.message));
        });

        proc.on("close", code => {
            clearTimeout(timer);

            // Find whatever file yt-dlp produced (also cleans leftovers on failure)
            const produced = fs.readdirSync(TMP_DIR).filter(f => f.startsWith(prefix));

            if (code !== 0) {
                console.error("[sing] yt-dlp exit code:", code);
                console.error("[sing] yt-dlp stderr:", stderr.slice(-600));
                produced.forEach(f => safeUnlink(path.join(TMP_DIR, f)));
                return reject(new Error(explainError(stderr, "yt-dlp failed (code " + code + ")")));
            }

            // Ignore partial files like .part
            const found = produced.find(f => !f.endsWith(".part") && !f.endsWith(".ytdl"));
            if (!found) return reject(new Error("yt-dlp produced no file"));

            const file = path.join(TMP_DIR, found);
            const size = fs.statSync(file).size;
            if (size < 5000) {
                safeUnlink(file);
                return reject(new Error("Downloaded file was empty"));
            }
            if (size > MAX_BYTES) {
                safeUnlink(file);
                return reject(new Error("That song file is too big"));
            }

            resolve({ file, ext: path.extname(found).slice(1).toLowerCase(), size });
        });
    });
}

/* ---------------- command ---------------- */

export default {
    config: {
        name: "sing",
        cooldown: 10,
        countDown: 10,
        aliase: ["music", "song", "ytmp3"],
        description: "Download a song from YouTube as audio.",
        role: 0,
        category: "media",
        usage: "sing <YouTube URL or search query>"
    },

    async onRun({ sock, event, args }) {
        const chatId = event.key.remoteJid;

        if (!args || args.length === 0) {
            return await send(sock, chatId, {
                text: "Please give me a song name or a YouTube link.\nExample: !sing burna boy last last"
            }, event);
        }

        if (active >= MAX_ACTIVE) {
            return await send(sock, chatId, {
                text: "⏳ I'm busy with other songs. Try again in a minute."
            }, event);
        }

        active++;
        let filePath = null;

        try {
            const query = args.join(" ").trim();
            await send(sock, chatId, { text: "🔎 Searching..." }, event);

            const video = await findVideo(query);
            console.log("[sing] found:", video ? video.title : "nothing");
            if (!video) return await send(sock, chatId, { text: "No results found." }, event);

            const title = String(video.title || "Song");
            const caption =
                `🎵 ${title}\n` +
                (video.timestamp ? `⏱️ ${video.timestamp}\n` : "") +
                `🔗 ${video.url}\n\n⏳ Getting the audio...`;

            try {
                if (!video.thumbnail) throw new Error("no thumbnail");
                await send(sock, chatId, { image: { url: video.thumbnail }, caption }, event);
            } catch (error) {
                await send(sock, chatId, { text: caption }, event);
            }

            const media = await downloadAudio(video.url);
            filePath = media.file;
            console.log("[sing] saved:", media.ext, media.size, "bytes");

            const mime = MIME[media.ext] || "audio/mpeg";
            const fileName =
                title.replace(/[<>:"\/\\|?*\x00-\x1F]/g, "").slice(0, 40) + "." + media.ext;

            if (PLAYABLE.has(media.ext)) {
                try {
                    await send(sock, chatId, {
                        audio: { url: filePath }, mimetype: mime, fileName, ptt: false
                    }, event);
                } catch (sendError) {
                    console.error("[sing] audio send failed, sending as file:", sendError.message);
                    await send(sock, chatId, {
                        document: { url: filePath }, mimetype: mime, fileName
                    }, event);
                }
            } else {
                await send(sock, chatId, {
                    document: { url: filePath }, mimetype: mime, fileName
                }, event);
            }
            console.log("[sing] sent");
        } catch (error) {
            console.error("[sing] error:", error.message);
            const text = DEBUG
                ? "❌ " + String(error.message).slice(0, 150)
                : "❌ Couldn't get that song right now. Try again in a moment!";
            try {
                await send(sock, chatId, { text }, event);
            } catch (e) {
                console.error("[sing] could not send the error message:", e.message);
            }
        } finally {
            active = Math.max(0, active - 1);
            safeUnlink(filePath);
        }
    }
};