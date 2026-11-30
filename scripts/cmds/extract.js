import { panel } from "../../utils/menu.js";

// Use the same unwrap logic as utils/ai.js to handle ALL WhatsApp message wrappers
function unwrap(message) {
 let current = message;
 for (let i = 0; i < 5 && current; i++) {
  const inner =
   current.ephemeralMessage?.message ||
   current.viewOnceMessage?.message ||
   current.viewOnceMessageV2?.message ||
   current.viewOnceMessageV2Extension?.message ||
   current.documentWithCaptionMessage?.message ||
   current.editedMessage?.message;
  if (!inner) break;
  current = inner;
 }
 return current;
}

async function getDownloader() {
 try { return (await import("baileys")).downloadMediaMessage; }
 catch { return (await import("@whiskeysockets/baileys")).downloadMediaMessage; }
}

async function extractMedia(sock, event, jid) {
 const contextInfo = event.message?.extendedTextMessage?.contextInfo;
 const quoted = contextInfo?.quotedMessage;
 if (!quoted) return { error: "Reply to a view-once image, video, or audio to extract it." };

 // Unwrap all layers (viewOnce, ephemeral, etc.)
 const unwrapped = unwrap(quoted);
 if (!unwrapped) return { error: "Could not read that message." };

 // Detect media type
 const quotedKey = {
  remoteJid: jid,
  id: contextInfo.stanzaId || event.key.id,
  participant: contextInfo.participant
 };
 let type = null, mediaMsg = null;
 if (unwrapped.imageMessage) {
  type = "image";
  mediaMsg = { key: quotedKey, message: { imageMessage: unwrapped.imageMessage } };
 } else if (unwrapped.videoMessage) {
  type = "video";
  mediaMsg = { key: quotedKey, message: { videoMessage: unwrapped.videoMessage } };
 } else if (unwrapped.audioMessage) {
  type = "audio";
  mediaMsg = { key: quotedKey, message: { audioMessage: unwrapped.audioMessage } };
 } else if (unwrapped.documentMessage) {
  type = "document";
  mediaMsg = { key: quotedKey, message: { documentMessage: unwrapped.documentMessage } };
 } else if (unwrapped.stickerMessage) {
  type = "sticker";
  mediaMsg = { key: quotedKey, message: { stickerMessage: unwrapped.stickerMessage } };
 }

 if (!type || !mediaMsg) return { error: "No extractable media found in that message. Reply to an image, video, audio, sticker, or document." };

 const download = await getDownloader();
 const silent = { level: "silent", info(){}, warn(){}, error(){}, debug(){}, trace(){}, child(){ return silent; } };
 const buffer = await download(mediaMsg, "buffer", {}, {
  logger: silent,
  reuploadRequest: sock.updateMediaMessage
 });
 if (!buffer?.length) return { error: "Failed to download the media. It may have expired — ask the sender to resend." };

 return {
  type,
  buffer,
  caption: unwrapped.imageMessage?.caption || unwrapped.videoMessage?.caption || unwrapped.documentMessage?.caption || "",
  mimetype: unwrapped.audioMessage?.mimetype || unwrapped.documentMessage?.mimetype || "",
  fileName: unwrapped.documentMessage?.fileName || "extracted_file",
  ptt: Boolean(unwrapped.audioMessage?.ptt)
 };
}

export default {
 config: {
  name: "extract",
  aliases: ["ex", "viewonce", "vo", "reveal"],
  description: "👁️ Extract view-once images, videos, audio, stickers, and documents",
  usage: "!extract (reply to a view-once message)",
  role: 0,
  cooldown: 5,
  category: "media"
 },
 async onRun({ sock, event, message }) {
  const jid = event.key.remoteJid;

  try {
   const result = await extractMedia(sock, event, jid);
   if (result.error) return message.reply(panel("👁️ Extract / Error", [result.error], "Josh System · Media"));

   const { type, buffer, caption, mimetype, fileName, ptt } = result;
   const captionText = caption ? `\n📝 ${caption}` : "";

   switch (type) {
    case "image":
     await sock.sendMessage(jid, { image: buffer, caption: `👁️ *Extracted image*${captionText}` }, { quoted: event });
     break;
    case "video":
     await sock.sendMessage(jid, { video: buffer, caption: `👁️ *Extracted video*${captionText}` }, { quoted: event });
     break;
    case "audio":
     await sock.sendMessage(jid, { audio: buffer, mimetype: mimetype || "audio/mp4", ptt }, { quoted: event });
     break;
    case "sticker":
     await sock.sendMessage(jid, { sticker: buffer }, { quoted: event });
     break;
    case "document":
     await sock.sendMessage(jid, { document: buffer, mimetype: mimetype || "application/octet-stream", fileName: fileName || "extracted_file", caption: caption ? `👁️ *Extracted file*\n📝 ${caption}` : undefined }, { quoted: event });
     break;
   }
   await sock.sendMessage(jid, { react: { text: "👁️", key: event.key } });
  } catch (error) {
   await message.reply(panel("👁️ Extract / Error", [`Failed: ${String(error.message).slice(0, 200)}`, "", "The media may have expired. Ask the sender to resend it."], "Josh System · Media"));
  }
 }
};
