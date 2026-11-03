/**
 * scan.js — Vision AI for Josh System
 *
 * Reply to an image, video thumbnail, or PDF and send:
 *   !scan <question or instruction>
 *
 * Uses Groq's vision-capable model (qwen qvq or llava) to analyse
 * the attached media and answer the prompt.
 */

import axios from "axios";
import fs from "fs-extra";
import path from "path";

console.log("[scan] v1 loaded");

const GROQ_KEY    = process.env.GROQ_API_KEY || "";
const GROQ_URL    = "https://api.groq.com/openai/v1/chat/completions";
// Groq vision models — try in order (model availability may change)
const VISION_MODELS = [
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "llava-v1.5-7b-4096-preview",
];

const TMP_DIR = path.join(process.cwd(), "cache", "tmp");

const SYSTEM_PROMPT = `You are the Josh System Vision AI — Near World's Smartest Detective.
You analyse images, documents, and screenshots with expert precision.
Describe what you see clearly and answer the user's question directly.
Be concise but thorough. Never mention internal errors or technical stack details.`;

/* ------------------------------------------------------------------ */
/*  Download a media URL into a temp buffer and base64-encode it       */
/* ------------------------------------------------------------------ */
async function fetchMediaBase64(url) {
    const res = await axios.get(url, {
        responseType: "arraybuffer",
        timeout: 30000,
        headers: { "User-Agent": "JoshSystem/2.0" }
    });
    return Buffer.from(res.data).toString("base64");
}

/* ------------------------------------------------------------------ */
/*  Extract the image / document URL from the quoted message           */
/* ------------------------------------------------------------------ */
function getMediaInfo(event) {
    const msg = event.message;
    if (!msg) return null;

    // Check all common wrapper types for the quoted/replied message
    const ctx =
        msg.extendedTextMessage?.contextInfo ||
        msg.imageMessage?.contextInfo ||
        msg.videoMessage?.contextInfo || null;

    const quoted = ctx?.quotedMessage;
    if (!quoted) return null;

    // Walk through inner wrappers
    let inner = quoted;
    for (let i = 0; i < 4; i++) {
        const next =
            inner.ephemeralMessage?.message ||
            inner.viewOnceMessage?.message ||
            inner.viewOnceMessageV2?.message ||
            inner.documentWithCaptionMessage?.message;
        if (!next) break;
        inner = next;
    }

    if (inner.imageMessage) {
        return { type: "image", message: inner.imageMessage, mimetype: inner.imageMessage.mimetype || "image/jpeg" };
    }
    if (inner.videoMessage) {
        return { type: "video", message: inner.videoMessage, mimetype: inner.videoMessage.mimetype || "video/mp4" };
    }
    if (inner.documentMessage) {
        return { type: "document", message: inner.documentMessage, mimetype: inner.documentMessage.mimetype || "application/pdf" };
    }
    return null;
}

/* ------------------------------------------------------------------ */
/*  Ask Groq vision model                                               */
/* ------------------------------------------------------------------ */
async function askVision(base64Data, mimeType, prompt) {
    if (!GROQ_KEY) throw new Error("No AI key configured");

    const isImage = mimeType.startsWith("image/") || mimeType.startsWith("video/");
    const imageUrl = `data:${isImage ? mimeType : "image/jpeg"};base64,${base64Data}`;

    for (const model of VISION_MODELS) {
        try {
            const { data } = await axios.post(GROQ_URL,
                {
                    model,
                    messages: [
                        { role: "system", content: SYSTEM_PROMPT },
                        {
                            role: "user",
                            content: [
                                { type: "image_url", image_url: { url: imageUrl } },
                                { type: "text", text: prompt || "Describe this image in detail." }
                            ]
                        }
                    ],
                    temperature: 0.5,
                    max_tokens: 1024
                },
                {
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${GROQ_KEY}`
                    },
                    timeout: 45000
                }
            );
            const reply = data?.choices?.[0]?.message?.content?.trim();
            if (reply) return { reply, model };
        } catch (err) {
            console.error(`[scan] model ${model} failed:`, err.response?.status, err.message);
        }
    }
    throw new Error("Vision analysis not available right now");
}

/* ------------------------------------------------------------------ */
/*  Download media using Baileys sock.downloadMediaMessage              */
/* ------------------------------------------------------------------ */
async function downloadMedia(sock, mediaMessage) {
    fs.ensureDirSync(TMP_DIR);
    const buffer = await sock.downloadMediaMessage(mediaMessage);
    return buffer;
}

/* ------------------------------------------------------------------ */
/*  Command export                                                      */
/* ------------------------------------------------------------------ */
export default {
    config: {
        name: "scan",
        aliase: ["vision", "analyse", "analyze", "ocr", "read"],
        description: "👁️ Analyse an image or document with AI vision — reply to it and type !scan <question>",
        category: "ai",
        role: 0,
        cooldown: 10,
        usage: "!scan <question>  (reply to an image, screenshot, or PDF)"
    },

    onRun: async function ({ sock, event, args, message, threadID }) {
        if (!GROQ_KEY) {
            return message.reply("👁️ Vision analysis isn't available right now. Try again later.");
        }

        // Get the quoted/replied media
        const mediaInfo = getMediaInfo(event);

        if (!mediaInfo) {
            return message.reply(
                "👁️ *Scan — AI Vision*\n\n" +
                "Reply to an image, screenshot, or photo with:\n" +
                "`!scan <your question>`\n\n" +
                "Examples:\n" +
                "• `!scan What does this say?`\n" +
                "• `!scan Translate the text in this image`\n" +
                "• `!scan What is happening in this photo?`\n" +
                "• `!scan Is this a scam message?`"
            );
        }

        if (mediaInfo.type === "document" && !mediaInfo.mimetype?.includes("image")) {
            return message.reply(
                "👁️ PDF and non-image documents can't be scanned directly yet.\n" +
                "Send a screenshot of the page you want analysed!"
            );
        }

        const prompt = args.join(" ").trim() || "Describe this image in detail.";

        await message.reply("👁️ Analysing… give me a moment.");

        try {
            // Download the media
            const buffer = await downloadMedia(sock, mediaInfo.message);
            if (!buffer || buffer.length < 1000) {
                return message.reply("👁️ Couldn't load the image. Try sending it again and reply to it.");
            }

            const base64Data = buffer.toString("base64");
            const { reply, model } = await askVision(base64Data, mediaInfo.mimetype, prompt);

            const footer = `\n\n_🔍 Vision model: ${model.split("/").pop()}_`;
            await sock.sendMessage(threadID, {
                text: `👁️ *Scan Result*\n\n${reply}${footer}`
            }, { quoted: event });

        } catch (err) {
            console.error("[scan] error:", err.message);
            await message.reply("👁️ Vision analysis isn't available right now. Try again in a moment.");
        }
    }
};
