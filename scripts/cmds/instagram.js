import axios from "axios";
import fs from "fs";
import path from "path";
import os from "os";

export default {
  config: {
    name: "instagram",
    aliase: ["ig", "igdl", "reels"],
    cooldown: 10,
    description: "Download Instagram videos, reels, or photos from a URL",
    category: "media",
    role: 0,
    author: "sypher",
    usage: "instagram <instagram url>"
  },

  async onRun({ sock, event, args, message }) {
    const chatId = event.key.remoteJid;

    const url = args[0];
    if (!url || !url.includes("instagram.com")) {
      return await sock.sendMessage(
        chatId,
        { text: "❌ Please provide a valid Instagram URL.\n\nUsage: *instagram <url>*\nExample: *instagram https://www.instagram.com/reel/abc123/*" },
        { quoted: event }
      );
    }

    await sock.sendMessage(chatId, { text: "📥 Downloading Instagram media... Please wait." }, { quoted: event });

    try {
      // Primary API: saveinsta / instasave
      const apiUrl = `https://api.saveinsta.app/v2/media?url=${encodeURIComponent(url)}`;
      let mediaItems = null;

      try {
        const res = await axios.get(apiUrl, {
          headers: { "User-Agent": "Mozilla/5.0" },
          timeout: 15000
        });

        if (res.data && (res.data.medias || res.data.media)) {
          mediaItems = res.data.medias || res.data.media;
        }
      } catch (_) {}

      // Fallback API: SnapInsta compatible endpoint
      if (!mediaItems) {
        try {
          const fallbackRes = await axios.post(
            "https://v3.saveinsta.app/api/ajaxSearch",
            `q=${encodeURIComponent(url)}&t=media&lang=en`,
            {
              headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "User-Agent": "Mozilla/5.0",
                "X-Requested-With": "XMLHttpRequest",
              },
              timeout: 15000
            }
          );

          const data = fallbackRes.data;
          if (data && data.data) {
            // Parse URLs from HTML data response
            const urlMatches = data.data.match(/https:\/\/[^\s"'<>]+\.(mp4|jpg|jpeg|png)[^\s"'<>]*/gi);
            if (urlMatches && urlMatches.length > 0) {
              mediaItems = urlMatches.map(u => ({ url: u, type: u.includes(".mp4") ? "video" : "image" }));
            }
          }
        } catch (_) {}
      }

      // Second fallback: instagramsave API
      if (!mediaItems) {
        try {
          const r2 = await axios.get(
            `https://instagramsave.xyz/api/v1?url=${encodeURIComponent(url)}`,
            { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 15000 }
          );
          if (r2.data && r2.data.result) {
            mediaItems = r2.data.result;
          }
        } catch (_) {}
      }

      if (!mediaItems || mediaItems.length === 0) {
        return await sock.sendMessage(
          chatId,
          { text: "❌ Could not download from that Instagram link. Make sure the post is *public* and the URL is correct." },
          { quoted: event }
        );
      }

      // Send up to 5 media items
      const toSend = mediaItems.slice(0, 5);
      let sent = 0;

      for (const item of toSend) {
        const mediaUrl = item.url || item.download_url || item;
        if (!mediaUrl || typeof mediaUrl !== "string") continue;

        const isVideo = mediaUrl.includes(".mp4") || item.type === "video";
        const ext = isVideo ? "mp4" : "jpg";
        const tmpFile = path.join(os.tmpdir(), `ig_${Date.now()}_${sent}.${ext}`);

        try {
          const writer = fs.createWriteStream(tmpFile);
          const stream = await axios({
            url: mediaUrl,
            method: "GET",
            responseType: "stream",
            timeout: 30000,
            headers: { "User-Agent": "Mozilla/5.0" }
          });
          stream.data.pipe(writer);

          await new Promise((resolve, reject) => {
            writer.on("finish", resolve);
            writer.on("error", reject);
          });

          if (isVideo) {
            await sock.sendMessage(
              chatId,
              {
                video: { url: tmpFile },
                mimetype: "video/mp4",
                caption: sent === 0 ? "📸 _Downloaded via Sypher bot_" : ""
              },
              { quoted: event }
            );
          } else {
            await sock.sendMessage(
              chatId,
              {
                image: { url: tmpFile },
                caption: sent === 0 ? "📸 _Downloaded via Sypher bot_" : ""
              },
              { quoted: event }
            );
          }

          sent++;
          fs.unlink(tmpFile, () => {});
        } catch (itemErr) {
          // Skip this item and try the next
        }
      }

      if (sent === 0) {
        await sock.sendMessage(
          chatId,
          { text: "❌ Failed to download the media. The post may be private or the link expired." },
          { quoted: event }
        );
      }

    } catch (error) {
      await sock.sendMessage(
        chatId,
        { text: `❌ Error: ${error.message}` },
        { quoted: event }
      );
    }
  }
};
