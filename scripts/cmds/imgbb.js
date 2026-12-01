import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { safePublicRequest } from "../../utils/safe-http.js";

const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const advertisedSize = node => Number(node?.fileLength?.toString?.() ?? node?.fileLength ?? 0);

async function fetchPublicMedia(url) {
    const response = await safePublicRequest(url, {
        responseType: "arraybuffer",
        timeout: 15000,
        maxContentLength: MAX_MEDIA_BYTES,
        validateStatus: () => true
    });
    if (response.status < 200 || response.status >= 300) throw new Error(`Media server returned HTTP ${response.status}.`);
    const mime = String(response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const allowedImage = /^image\/(jpeg|png|webp|gif)$/.test(mime);
    const allowedVideo = mime === "video/mp4";
    if (!allowedImage && !allowedVideo) throw new Error("Use a JPEG, PNG, WebP, GIF, or MP4 URL.");
    const buffer = Buffer.from(response.data);
    if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) throw new Error("Media must be between 1 byte and 8 MiB.");
    return { buffer, mime, type: mime.startsWith("video/") ? "video" : "image" };
}

export default {
    config: {
        name: "sharemedia",
        cooldown: 10,
        aliases: ["img", "imgbb"],
        description: "Send an image or video into this chat without using an image-hosting API.",
        category: "media",
        usage: "!sharemedia <public image/video URL> | reply to an image/video/sticker"
    },

    async onRun({ sock, event, args }) {
        const chatId = event.key.remoteJid;
        const quoted = event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        let media;

        try {
            const url = args[0]?.trim();
            if (/^https?:\/\/\S+$/i.test(url || "")) {
                media = await fetchPublicMedia(url);
            } else {
                const node = quoted?.imageMessage || quoted?.videoMessage || quoted?.stickerMessage;
                if (!node) {
                    return sock.sendMessage(chatId, {
                        text: "Use !sharemedia with a public image/video URL, or reply to an image, video, or sticker."
                    }, { quoted: event });
                }
                const size = advertisedSize(node);
                if (size > MAX_MEDIA_BYTES) throw new Error("Media over 8 MiB is not supported.");
                const message = { message: { imageMessage: quoted.imageMessage || undefined, videoMessage: quoted.videoMessage || undefined, stickerMessage: quoted.stickerMessage || undefined } };
                const buffer = Buffer.from(await downloadMediaMessage(message, "buffer"));
                if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) throw new Error("Media must be between 1 byte and 8 MiB.");
                media = {
                    buffer,
                    mime: node.mimetype || (quoted.videoMessage ? "video/mp4" : quoted.stickerMessage ? "image/webp" : "image/jpeg"),
                    type: quoted.videoMessage ? "video" : quoted.stickerMessage ? "sticker" : "image"
                };
            }

            if (media.type === "sticker") {
                await sock.sendMessage(chatId, { sticker: media.buffer }, { quoted: event });
            } else {
                const key = media.type === "video" ? "video" : "image";
                await sock.sendMessage(chatId, {
                    [key]: media.buffer,
                    mimetype: media.mime,
                    caption: "Sent directly in this chat; no third-party hosting service was used."
                }, { quoted: event });
            }
        } catch (error) {
            console.error("[sharemedia] error:", error.message);
            try {
                await sock.sendMessage(chatId, {
                    text: `❌ Could not send that media: ${String(error.message).slice(0, 180)}`
                }, { quoted: event });
            } catch {}
        }
    }
};
