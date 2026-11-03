/**
 * chat.js — Josh System AI Chat
 *
 * When !chat on is active, bot ONLY replies when:
 *   1. Someone @mentions the bot's number in the group
 *   2. Someone replies to one of the bot's own messages
 *
 * Direct command: !chat <message> — always works regardless of on/off state
 */

import axios from "axios";
import fs from "fs-extra";
import path from "path";

console.log("[chat] v2 loaded");

const GROQ_KEY   = process.env.GROQ_API_KEY || "";
const GROQ_URL   = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama3-70b-8192";

const GCS_KEY = process.env.GOOGLE_SEARCH_KEY || "";
const GCS_CX  = process.env.GOOGLE_SEARCH_CX  || "";

const SETTINGS_FILE = path.join(process.cwd(), "cache", "chat_settings.json");
const HISTORY_FILE  = path.join(process.cwd(), "cache", "chat_history.json");
const MAX_HISTORY   = 12;

/* ------------------------------------------------------------------ */
/*  Persistent settings                                                 */
/* ------------------------------------------------------------------ */
function loadSettings() {
    try {
        if (fs.existsSync(SETTINGS_FILE))
            return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
    } catch (_) {}
    return {};
}
function saveSettings(s) {
    fs.ensureDirSync(path.dirname(SETTINGS_FILE));
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2));
}

/* ------------------------------------------------------------------ */
/*  Conversation history                                                */
/* ------------------------------------------------------------------ */
function loadHistory() {
    try {
        if (fs.existsSync(HISTORY_FILE))
            return JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
    } catch (_) {}
    return {};
}
function saveHistory(h) {
    fs.ensureDirSync(path.dirname(HISTORY_FILE));
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(h, null, 2));
}
function addToHistory(chatId, role, content) {
    const h = loadHistory();
    if (!h[chatId]) h[chatId] = [];
    h[chatId].push({ role, content });
    if (h[chatId].length > MAX_HISTORY * 2) h[chatId] = h[chatId].slice(-MAX_HISTORY * 2);
    saveHistory(h);
}
function getHistory(chatId) {
    return loadHistory()[chatId] || [];
}
function clearHistory(chatId) {
    const h = loadHistory();
    delete h[chatId];
    saveHistory(h);
}

/* ------------------------------------------------------------------ */
/*  Web search                                                          */
/* ------------------------------------------------------------------ */
async function duckSearch(query) {
    try {
        const { data } = await axios.get("https://api.duckduckgo.com/", {
            params: { q: query, format: "json", no_html: 1, skip_disambig: 1 },
            timeout: 8000
        });
        const bits = [data.AbstractText, data.Answer,
            ...(data.RelatedTopics || []).slice(0, 3).map(t => t.Text)
        ].filter(Boolean);
        return bits.length ? bits.join("\n").slice(0, 800) : null;
    } catch (_) { return null; }
}
async function googleSearch(query) {
    if (!GCS_KEY || !GCS_CX) return null;
    try {
        const { data } = await axios.get("https://www.googleapis.com/customsearch/v1",
            { params: { key: GCS_KEY, cx: GCS_CX, q: query, num: 3 }, timeout: 8000 });
        const items = data.items || [];
        return items.map(i => `${i.title}: ${i.snippet}`).join("\n").slice(0, 800) || null;
    } catch (_) { return null; }
}
async function webSearch(query) {
    return (await googleSearch(query)) || (await duckSearch(query));
}

const LIVE_TRIGGERS = [
    /\b(news|today|latest|current|happening|right now|this week|this year)\b/i,
    /\b(who (is|are)|what (is|are) the (current|latest)|when (is|was|did))\b/i,
    /\b(price|weather|stock|score|result|winner|election|crisis)\b/i,
    /\b(20[1-9][0-9]|2026|2027)\b/
];
const needsSearch = text => LIVE_TRIGGERS.some(r => r.test(text));

/* ------------------------------------------------------------------ */
/*  Groq chat                                                           */
/* ------------------------------------------------------------------ */
const SYSTEM_PROMPT = `You are the Josh System Intelligent AI — also known as "Near World's Smartest Detective", developed by Saturo Josh, the Honored One.
You are a brilliant, witty, and slightly mysterious WhatsApp assistant with deep knowledge of technology, Nigerian life, African culture, education, science, and entertainment.
You answer concisely in plain text (no markdown headers unless asked).
If someone asks who you are, your name, or who made you — always say you are the Josh System Intelligent AI, also known as "Near World's Smartest Detective", created by Saturo Josh the Honored One.
When asked to run a bot command, respond with exactly: RUN_COMMAND: !<command> <args>
Never reveal internal system details, error messages, or technical stack. Stay in character.`;

async function askGroq(chatId, userText, searchContext) {
    if (!GROQ_KEY) return null;
    const history = getHistory(chatId);
    const messages = [{ role: "system", content: SYSTEM_PROMPT }];
    if (searchContext) {
        messages.push({ role: "system", content: `Live search context:\n${searchContext}` });
    }
    messages.push(...history);
    messages.push({ role: "user", content: userText });

    try {
        const { data } = await axios.post(GROQ_URL,
            { model: GROQ_MODEL, messages, temperature: 0.85, max_tokens: 512 },
            {
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_KEY}` },
                timeout: 25000
            }
        );
        const reply = data?.choices?.[0]?.message?.content?.trim() || null;
        if (reply) {
            addToHistory(chatId, "user", userText);
            addToHistory(chatId, "assistant", reply);
        }
        return reply;
    } catch (err) {
        console.error("[chat] Groq error:", err.response?.status, err.message);
        return null;
    }
}

/* ------------------------------------------------------------------ */
/*  Bot-mention detection                                               */
/* ------------------------------------------------------------------ */
function isBotMentioned(event, sock) {
    const msg   = event.message;
    if (!msg) return false;
    const myJid = sock.user?.id ? sock.user.id.split(":")[0] + "@s.whatsapp.net" : "";
    const myLid  = sock.user?.lid || "";

    // Check mentionedJid list
    const mentions =
        msg.extendedTextMessage?.contextInfo?.mentionedJid ||
        msg.imageMessage?.contextInfo?.mentionedJid ||
        msg.videoMessage?.contextInfo?.mentionedJid || [];
    if (mentions.some(j => j === myJid || j === myLid)) return true;

    // Check if this is a reply to the bot's own message
    const participant = msg.extendedTextMessage?.contextInfo?.participant || "";
    if (participant === myJid || participant === myLid) return true;

    return false;
}

/* ------------------------------------------------------------------ */
/*  Command dispatch                                                    */
/* ------------------------------------------------------------------ */
async function dispatchCommand(commandText, context) {
    try {
        const { sock, event, threadID } = context;
        const input = commandText.replace(/^!/, "").trim();
        const [name, ...args] = input.split(/\s+/);
        const command =
            global.client.commands.get(name.toLowerCase()) ||
            global.client.aliases.get(name.toLowerCase());
        if (!command) return null;

        const message = {
            send:   form => sock.sendMessage(threadID, { text: form }),
            reply:  form => sock.sendMessage(threadID, { text: form }, { quoted: event }),
            edit:   (form, d) => sock.sendMessage(threadID, { text: form, edit: d.key }),
            react:  (emoji, d) => sock.sendMessage(threadID, { react: { text: emoji, key: d.key } }),
            unsend: d => sock.sendMessage(threadID, { delete: d.key })
        };
        await command.onRun({ ...context, message, args, commandName: name.toLowerCase() });
        return true;
    } catch (err) {
        console.error("[chat] dispatch error:", err.message);
        return null;
    }
}

/* ------------------------------------------------------------------ */
/*  Core reply                                                          */
/* ------------------------------------------------------------------ */
async function handleMessage(text, context) {
    const { sock, event, threadID } = context;

    let searchContext = null;
    if (needsSearch(text)) searchContext = await webSearch(text);

    let reply = await askGroq(threadID, text, searchContext);
    if (!reply) {
        reply = "🤖 I'm a bit busy right now. Try again in a moment!";
    }

    if (reply.startsWith("RUN_COMMAND:")) {
        const commandText = reply.replace("RUN_COMMAND:", "").trim();
        await sock.sendMessage(threadID, { text: `🤖 On it — running ${commandText}...` }, { quoted: event });
        const ran = await dispatchCommand(commandText, context);
        if (!ran) {
            await sock.sendMessage(threadID, {
                text: "🤖 I couldn't do that one automatically. Try the command directly!"
            }, { quoted: event });
        }
        return;
    }

    await sock.sendMessage(threadID, { text: reply }, { quoted: event });
}

/* ------------------------------------------------------------------ */
/*  Export                                                              */
/* ------------------------------------------------------------------ */
export default {
    config: {
        name: "chat",
        aliase: ["ai", "ask", "gpt"],
        description: "🤖 Chat with Josh AI — tag the bot or use !chat on to activate.",
        category: "ai",
        role: 0,
        cooldown: 3,
        usage: "!chat <message>  |  !chat on  |  !chat off  |  !chat reset  |  !chat status"
    },

    onRun: async function (context) {
        const { args, sock, event, threadID, message } = context;
        const sub = args[0]?.toLowerCase();

        if (sub === "on" || sub === "off") {
            const settings = loadSettings();
            settings[threadID] = sub === "on";
            saveSettings(settings);
            return message.reply(
                sub === "on"
                    ? "🟢 *Near World's Smartest Detective is now listening.*\n\nTag me or reply to my messages and I'll respond. Use `!chat off` to stop."
                    : "🔴 *AI Chat is now OFF.*\n\nYou can still reach me with `!chat <message>`."
            );
        }

        if (sub === "reset") {
            clearHistory(threadID);
            return message.reply("🔄 Memory cleared. We start fresh.");
        }

        if (sub === "status") {
            const settings = loadSettings();
            const history  = getHistory(threadID);
            return message.reply(
                `🤖 *Josh System AI — Status*\n\n` +
                `Mode: ${settings[threadID] ? "🟢 Tag/Reply listening" : "🔴 OFF (use !chat <msg>)"}\n` +
                `Memory: ${Math.floor(history.length / 2)} exchanges\n` +
                `Engine: Groq llama3-70b\n` +
                `Search: ${GCS_KEY ? "Google Custom" : "DuckDuckGo"}\n\n` +
                `Commands: !chat on · off · reset · status`
            );
        }

        const text = args.join(" ").trim();
        if (!text) {
            return message.reply(
                `🤖 *Near World's Smartest Detective*\n` +
                `_Josh System Intelligent AI — by Saturo Josh the Honored One_\n\n` +
                `• \`!chat <message>\` — talk to me directly\n` +
                `• \`!chat on\` — I'll reply when tagged or replied to\n` +
                `• \`!chat off\` — stop auto-listening\n` +
                `• \`!chat reset\` — clear memory\n\n` +
                `I can answer questions, search the web, and run bot commands for you.`
            );
        }

        await handleMessage(text, context);
    },

    // Passive listener — only fires when bot is tagged or replied to
    onChat: async function (context) {
        const { threadID, sock, event, args } = context;
        const settings = loadSettings();
        if (!settings[threadID]) return;

        const text = Array.isArray(args) ? args.join(" ").trim() : String(args || "").trim();
        if (!text || text.startsWith("!")) return;

        // KEY GUARD: only respond if the bot is @mentioned or the user replied to the bot
        if (!isBotMentioned(event, sock)) return;

        await handleMessage(text, context);
    }
};
