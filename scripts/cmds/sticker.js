import pkg from "wa-sticker-formatter";
const { Sticker, StickerTypes } = pkg;
import { downloadMediaMessage } from "@whiskeysockets/baileys";

export default {
  config: {
    name: "sticker",
    description: "Create a sticker from an image, GIF, or short video.",
    usage: ".sticker (reply to media)",
    role: 0,
    cooldown: 5,
    aliases: ["sticker", "stik"],
    category: "media",
  },
  onRun: async ({ sock, event, args }) => {
    const quoted = event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const jid = event.key.remoteJid;

    const sendText = async (text) => {
      await sock.sendMessage(jid, { text }, { quoted: event });
    };

    if (!quoted) {
      await sendText("Please reply to an image, GIF, or short video to create a sticker.");
      return;
    }

    let mediaBuffer;
    if (quoted.imageMessage) {
      mediaBuffer = await downloadMediaMessage(
        { message: { imageMessage: quoted.imageMessage } },
        "buffer"
      );
    } else if (quoted.videoMessage) {
      if (quoted.videoMessage.seconds > 10) {
        await sendText("Video too long. Please use a video under 10 seconds.");
        return;
      }
      mediaBuffer = await downloadMediaMessage(
        { message: { videoMessage: quoted.videoMessage } },
        "buffer"
      );
    } else if (quoted.stickerMessage && quoted.stickerMessage.isAnimated) {
      mediaBuffer = await downloadMediaMessage(
        { message: { stickerMessage: quoted.stickerMessage } },
        "buffer"
      );
    } else {
      await sendText("Unsupported media type. Please reply to an image, GIF, or short video.");
      return;
    }

    try {
      const sticker = new Sticker(mediaBuffer, {
        type: StickerTypes.FULL,
        pack: args.join(" ") || "Josh System",
        author: "Josh",
      });
      const stickerBuffer = await sticker.toBuffer();
      await sock.sendMessage(jid, { sticker: stickerBuffer }, { quoted: event });
    } catch (e) {
      console.error("[sticker] error:", e.message);
      await sendText("❌ Couldn't create the sticker. Make sure the media is a valid image, GIF, or short video.");
    }
  },
};
