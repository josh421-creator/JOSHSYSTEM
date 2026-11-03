import axios from "axios";
import fs from "fs";
import path from "path";
import os from "os";
import yts from "yt-search";

export default {
    config: {
        name: "play",
        description: "🎵 Search and play audio from YouTube",
        role: 0,
        category: "media",
        maintainer: "Josh",
        cooldown: 10,
        usage: "!play <song name or YouTube URL>"
    },

    async onRun({ sock, event, threadID, message, args }) {
        if (!args.length) {
            return message.reply(
                "🎵 *Play* — Usage:\n`!play <song name or URL>`\n\nExample: `!play Burna Boy Last Last`"
            );
        }

        const query = args.join(" ").trim();
        await message.react("⏳", event);

        try {
            // Search YouTube
            await sock.sendMessage(threadID, {
                text: `🔎 Searching for: *${query}*...`
            }, { quoted: event });

            const isUrl = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(query);
            let videoUrl;
            let title = query;

            if (isUrl) {
                videoUrl = query;
            } else {
                const search = await yts(query);
                const video = search.videos?.[0];
                if (!video) {
                    await message.react("❌", event);
                    return message.reply("❌ No results found. Try a different search term.");
                }
                videoUrl = video.url;
                title = video.title;
            }

            await sock.sendMessage(threadID, {
                text: `🎵 Found: *${title}*\n⏳ Downloading audio...`
            }, { quoted: event });

            // savenow.to API (same one used in sing.js)
            const API_KEY = process.env.SAVENOW_API_KEY || "dfaxaxcb6d76f2f6a9894gjkege8a4ab232222";
            const apiUrl =
                `https://p.savenow.to/ajax/download.php?copyright=0&format=mp3` +
                `&url=${encodeURIComponent(videoUrl)}&api=${API_KEY}`;

            const { data: jobData } = await axios.get(apiUrl, { timeout: 30000 });
            if (!jobData?.success || !jobData?.progress_url) {
                throw new Error("Download service failed to start the job");
            }

            let downloadUrl = null;
            for (let i = 0; i < 25; i++) {
                const { data: prog } = await axios.get(jobData.progress_url, { timeout: 15000 });
                const link = prog?.download_url || prog?.url;
                if (link) { downloadUrl = link; break; }
                await new Promise(r => setTimeout(r, 2000));
            }
            if (!downloadUrl) throw new Error("Download timed out");

            const safeTitle = title.replace(/[<>":/\\|?*\x00-\x1F]/g, "").slice(0, 50);
            const tmpFile = path.join(os.tmpdir(), `play_${Date.now()}.mp3`);

            const stream = await axios({ url: downloadUrl, method: "GET", responseType: "stream", timeout: 60000 });
            const writer = fs.createWriteStream(tmpFile);
            stream.data.pipe(writer);
            await new Promise((resolve, reject) => {
                writer.on("finish", resolve);
                writer.on("error", reject);
            });

            await sock.sendMessage(threadID, {
                audio: { url: tmpFile },
                mimetype: "audio/mpeg",
                fileName: `${safeTitle}.mp3`,
                ptt: false
            }, { quoted: event });

            await message.react("✅", event);
            fs.unlink(tmpFile, () => {});

        } catch (error) {
            console.error("[play] error:", error.message);
            await message.react("❌", event);
            await message.reply(
                `❌ Couldn't play that track: ${error.message.slice(0, 100)}\n` +
                "💡 Try `!sing` instead for a different download method."
            );
        }
    }
};
