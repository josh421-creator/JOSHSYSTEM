/**
 * say.js - turn text into a Troy voice note.
 *   !say good morning everyone -> Troy says that
 *   (reply to any text message) !say -> Troy reads that message out loud
 */
import { groqKey } from "../../utils/ai.js";
import { isOwner } from "../../utils/access.js";
import { buildVoiceNote, hasFfmpeg, MAX_CHARS } from "../../utils/tts.js";

console.log("[say] v1 loaded");

const quotedText = event => {
    const q = event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    return q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || q?.videoMessage?.caption || "";
};

export default {
    config: {
        name: "say",
        aliase: ["voice", "vn", "speak", "tts"],
        description: "🎙️ Turn text into a Troy voice note: !say <text> (or reply to a message)",
        category: "ai",
        role: 0,
        cooldown: 8,
        usage: "!say <text> | reply to a message with !say"
    },

    onRun: async function (context) {
        const { sock, event, args, threadID, message } = context;
        if (!groqKey()) return message.reply("🎙️ Voice needs the Groq key (GROQ_API_KEY is missing in .env).");

        let text = (args || []).join(" ").trim() || quotedText(event).trim();
        if (!text) {
            return message.reply(
                "🎙️ *Say it in Troy's voice*\n\n• `!say good morning everyone`\n• Reply to any message with `!say` and I'll read it aloud\n\n" +
                `One voice: Troy. English only. Up to ${MAX_CHARS} characters.`
            );
        }
        const trimmed = text.length > MAX_CHARS;
        text = text.slice(0, MAX_CHARS);

        try { await sock.sendPresenceUpdate("recording", threadID); } catch (error) {}
        try {
            const content = await buildVoiceNote(text);
            await sock.sendMessage(threadID, content, { quoted: event });
            if (trimmed) await sock.sendMessage(threadID, { text: `_(Only the first ${MAX_CHARS} characters were spoken.)_` });
        } catch (error) {
            console.error("[say] error:", error.message);
            let owner = false;
            try { owner = Boolean(isOwner(context)); } catch (e) {}
            await message.reply("🎙️ Couldn't make that voice note right now." + (owner ? `\n\n🔧 Owner details: ${String(error.message).slice(0, 300)}` : ""));
        } finally {
            try { await sock.sendPresenceUpdate("paused", threadID); } catch (error) {}
        }
    }
};