import axios from "axios";
import fs from "fs-extra";
import path from "path";
import yts from "yt-search";

console.log("[sing] v2 loaded");

const TMP_DIR = path.join(process.cwd(), "cache", "tmp");
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_ACTIVE = 2; // keeps the 512 MB server safe
let active = 0;

const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// You can move this key to .env as SAVENOW_API_KEY
const API_KEY =
    process.env.SAVENOW_API_KEY || "dfaxaxcb6d76f2f6a9894gjkege8a4ab232222";

// Sends a message. If sending as a reply fails, it tries again without the reply.
async function send(sock, chatId, content, event) {
    try {
        return await sock.sendMessage(chatId, content, { quoted: event });
    } catch (error) {
        console.error("[sing] send with reply failed:", error.message);
        return await sock.sendMessage(chatId, content);
    }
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
        } catch (error) {}
    }
    const search = await yts(query);
    return search.videos?.[0] || null;
}

async function getDownloadUrl(videoUrl) {
    const apiUrl =
        `https://p.savenow.to/ajax/download.php?copyright=0&format=mp3` +
        `&url=${encodeURIComponent(videoUrl)}&api=${API_KEY}`;

    const { data } = await axios.get(apiUrl, {
        timeout: 30000,
        headers: { "User-Agent": UA }
    });

    if (!data?.success || !data.progress_url) {
        throw new Error("The download service did not start the job");
    }

    for (let i = 0; i < 25; i++) {
        const { data: progress } = await axios.get(data.progress_url, {
            timeout: 15000,
            headers: { "User-Agent": UA }
        });
        const link = progress?.download_url || progress?.url;
        if (link) return link;
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error("The download took too long");
}

async function saveMp3(downloadUrl) {
    fs.ensureDirSync(TMP_DIR);
    const file = path.join(
        TMP_DIR,
        `sing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp3`
    );

    try {
        const res = await axios({
            url: downloadUrl,
            method: "GET",
            responseType: "stream",
            timeout: 60000,
            headers: { "User-Agent": UA }
        });

        const length = Number(res.headers["content-length"] || 0);
        if (length > MAX_BYTES) {
            res.data.destroy();
            throw new Error("That song file is too big");
        }

        await new Promise((resolve, reject) => {
            const writer = fs.createWriteStream(file);
            const timer = setTimeout(() => {
                res.data.destroy();
                writer.destroy();
                reject(new Error("Download timeout"));
            }, 180000);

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
        if (size < 5000) throw new Error("Downloaded file was empty");
        if (size > MAX_BYTES) throw new Error("That song file is too big");
        return file;
    } catch (error) {
        try { fs.unlinkSync(file); } catch (e) {}
        throw error;
    }
}

export default {
    config: {
        name: "sing",
        cooldown: 10,
        countDown: 10,
        aliase: ["music", "song", "ytmp3"],
        description: "Download a song from YouTube as audio.",
        role: 0, // everyone can use it
        category: "media",
        usage: "sing <YouTube URL or search query>"
    },

    async onRun({ sock, event, args, senderID }) {
        const chatId = event.key.remoteJid;

        // Debug line: shows who called the command and from where
        console.log(
            "[sing] called | chat:", chatId,
            "| sender:", senderID,
            "| fromMe:", event.key.fromMe,
            "| group:", String(chatId).endsWith("@g.us")
        );

        if (!args || args.length === 0) {
            return await send(
                sock,
                chatId,
                { text: "Please give me a song name or a YouTube link.\nExample: !sing burna boy last last" },
                event
            );
        }

        if (active >= MAX_ACTIVE) {
            return await send(
                sock,
                chatId,
                { text: "⏳ I'm busy with other songs. Try again in a minute." },
                event
            );
        }

        active++;
        let filePath = null;

        try {
            const query = args.join(" ").trim();
            await send(sock, chatId, { text: "🔎 Searching..." }, event);

            const video = await findVideo(query);
            console.log("[sing] found:", video ? video.title : "nothing");
            if (!video) {
                return await send(sock, chatId, { text: "No results found." }, event);
            }

            const title = String(video.title || "Song");
            const caption =
                `🎵 ${title}\n` +
                `⏱️ ${video.timestamp || "unknown length"}\n` +
                `🔗 ${video.url}\n\n` +
                `⏳ Sending the audio...`;

            // A normal picture card works for every user
            try {
                await send(
                    sock,
                    chatId,
                    { image: { url: video.thumbnail }, caption },
                    event
                );
            } catch (error) {
                console.error("[sing] picture card failed:", error.message);
                await send(sock, chatId, { text: caption }, event);
            }

            const downloadUrl = await getDownloadUrl(video.url);
            console.log("[sing] got download link");

            filePath = await saveMp3(downloadUrl);
            console.log("[sing] saved file:", filePath);

            const fileName =
                title.replace(/[<>:"\/\\|?*\x00-\x1F]/g, "").slice(0, 40) + ".mp3";

            try {
                await send(
                    sock,
                    chatId,
                    {
                        audio: { url: filePath },
                        mimetype: "audio/mpeg",
                        fileName,
                        ptt: false
                    },
                    event
                );
                console.log("[sing] audio sent");
            } catch (sendError) {
                console.error("[sing] audio send failed, sending as file:", sendError.message);
                await send(
                    sock,
                    chatId,
                    {
                        document: { url: filePath },
                        mimetype: "audio/mpeg",
                        fileName
                    },
                    event
                );
                console.log("[sing] file sent");
            }
        } catch (error) {
            console.error("[sing] error:", error.message);
            try {
                await send(
                    sock,
                    chatId,
                    { text: "❌ Couldn't get that song right now. Try again in a moment!" },
                    event
                );
            } catch (e) {
                console.error("[sing] could not send the error message:", e.message);
            }
        } finally {
            active = Math.max(0, active - 1);
            if (filePath) {
                try { fs.unlinkSync(filePath); } catch (e) {}
            }
        }
    }
};
