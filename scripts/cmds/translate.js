// translate.js - Groq-powered translation for ANY language.
//
//   !tr                      (reply to a message)      -> English
//   !tr french               (reply to a message)      -> French
//   !tr yoruba Good morning                            -> Yoruba
//   !tr hello how are you                              -> English (no language given)
//   Also works when you reply to a photo (reads the text in it),
//   a document (PDF/Word/text) or a voice note.
import axios from "axios";
import { askText, describeImage, downloadMedia, extractText, findMedia, groqKey, quotedTextOf, toImageUrl, transcribe } from "../../utils/ai.js";

console.log("[translate] v3 loaded (Groq)");

const DEFAULT_LANG = process.env.TRANSLATE_DEFAULT || "English";
const MAX_CHARS = 15000;
const CHUNK = 3500;

// code -> name. Only used to recognise what you typed; Groq can translate far more.
const LANGS = {
    af: "Afrikaans", am: "Amharic", ar: "Arabic", az: "Azerbaijani", be: "Belarusian", bg: "Bulgarian",
    bn: "Bengali", bs: "Bosnian", ca: "Catalan", cs: "Czech", cy: "Welsh", da: "Danish", de: "German",
    el: "Greek", en: "English", eo: "Esperanto", es: "Spanish", et: "Estonian", eu: "Basque", fa: "Persian",
    fi: "Finnish", fr: "French", ga: "Irish", gl: "Galician", gu: "Gujarati", ha: "Hausa", he: "Hebrew",
    iw: "Hebrew", hi: "Hindi", hr: "Croatian", ht: "Haitian Creole", hu: "Hungarian", hy: "Armenian",
    id: "Indonesian", ig: "Igbo", is: "Icelandic", it: "Italian", ja: "Japanese", jw: "Javanese",
    ka: "Georgian", kk: "Kazakh", km: "Khmer", kn: "Kannada", ko: "Korean", ku: "Kurdish", ky: "Kyrgyz",
    la: "Latin", lb: "Luxembourgish", lo: "Lao", lt: "Lithuanian", lv: "Latvian", mg: "Malagasy",
    mi: "Maori", mk: "Macedonian", ml: "Malayalam", mn: "Mongolian", mr: "Marathi", ms: "Malay",
    mt: "Maltese", my: "Burmese", ne: "Nepali", nl: "Dutch", no: "Norwegian", ny: "Chichewa (Nyanja)",
    or: "Odia", pa: "Punjabi", pl: "Polish", ps: "Pashto", pt: "Portuguese", ro: "Romanian", ru: "Russian",
    rw: "Kinyarwanda", sd: "Sindhi", si: "Sinhala", sk: "Slovak", sl: "Slovenian", sm: "Samoan", sn: "Shona",
    so: "Somali", sq: "Albanian", sr: "Serbian", st: "Sesotho", su: "Sundanese", sv: "Swedish", sw: "Swahili",
    ta: "Tamil", te: "Telugu", tg: "Tajik", th: "Thai", tl: "Filipino", tr: "Turkish", uk: "Ukrainian",
    ur: "Urdu", uz: "Uzbek", vi: "Vietnamese", xh: "Xhosa", yi: "Yiddish", yo: "Yoruba", zh: "Chinese",
    "zh-tw": "Traditional Chinese", zu: "Zulu", tn: "Setswana", bem: "Bemba", pcm: "Nigerian Pidgin",
    ti: "Tigrinya", om: "Oromo", lg: "Luganda", ln: "Lingala", wo: "Wolof", ff: "Fula", ak: "Twi (Akan)",
    ee: "Ewe", ts: "Tsonga", ve: "Venda", ss: "Swati", nso: "Northern Sotho", ceb: "Cebuano", haw: "Hawaiian",
    co: "Corsican", fy: "Frisian", gd: "Scots Gaelic", hmn: "Hmong", ug: "Uyghur", tk: "Turkmen"
};

const NAME_TO_CODE = new Map();
for (const [code, name] of Object.entries(LANGS)) {
    NAME_TO_CODE.set(code, code);
    NAME_TO_CODE.set(name.toLowerCase(), code);
    NAME_TO_CODE.set(name.toLowerCase().replace(/\s*\(.*\)/, ""), code);
}
for (const [alias, code] of Object.entries({
    pidgin: "pcm", "naija": "pcm", nyanja: "ny", chichewa: "ny", twi: "ak", akan: "ak", "chinese simplified": "zh",
    mandarin: "zh", cantonese: "zh-tw", "traditional chinese": "zh-tw", farsi: "fa", filipino: "tl", tagalog: "tl",
    setswana: "tn", tswana: "tn", brazilian: "pt", "brazilian portuguese": "pt", flemish: "nl", burmese: "my"
})) NAME_TO_CODE.set(alias, code);

const cap = s => s.replace(/\b\w/g, c => c.toUpperCase());

function parseArgs(args, hasSource) {
    const a = [...args];
    if (a[0] && /^(to|into|in|->|=>|→)$/i.test(a[0])) a.shift();
    if (!a.length) return { lang: DEFAULT_LANG, text: "" };

    const one = a[0].toLowerCase().replace(/[:,;]+$/, "");
    const two = a.slice(0, 2).join(" ").toLowerCase().replace(/[:,;]+$/, "");

    if (a.length >= 2 && NAME_TO_CODE.has(two)) return { lang: LANGS[NAME_TO_CODE.get(two)] || cap(two), text: a.slice(2).join(" ") };
    if (NAME_TO_CODE.has(one)) return { lang: LANGS[NAME_TO_CODE.get(one)] || cap(one), text: a.slice(1).join(" ") };
    // Replying to something and typed a language we don't list: let Groq figure it out
    if (hasSource && a.length <= 3 && /^[\p{L}\s-]+$/u.test(a.join(" "))) return { lang: cap(a.join(" ")), text: "" };
    return { lang: DEFAULT_LANG, text: a.join(" ") };
}

async function groqTranslate(text, lang) {
    return askText({
        system:
            `You are a professional translator. Translate the user's text into ${lang}. ` +
            "Keep the meaning, tone, line breaks, emojis, names and formatting. " +
            "Output ONLY the translation, with no notes, quotes or explanations. " +
            `If the text is already in ${lang}, return it cleaned up.`,
        user: text,
        maxTokens: 2500,
        temperature: 0.2
    });
}

// Free fallback if Groq is unavailable (only for languages we know a code for)
async function googleFallback(text, lang) {
    const code = NAME_TO_CODE.get(lang.toLowerCase()) || NAME_TO_CODE.get(lang.toLowerCase().replace(/\s*\(.*\)/, ""));
    if (!code) throw new Error("no fallback for that language");
    const { data } = await axios.get("https://translate.googleapis.com/translate_a/single", {
        params: { client: "gtx", sl: "auto", tl: code === "zh-tw" ? "zh-TW" : code, dt: "t", q: text.slice(0, 4500) },
        timeout: 12000
    });
    return data[0].filter(i => i && i[0]).map(i => i[0]).join("");
}

function chunkText(text) {
    const parts = [];
    let rest = text;
    while (rest.length > CHUNK) {
        let cut = rest.lastIndexOf("\n", CHUNK);
        if (cut < CHUNK * 0.5) cut = rest.lastIndexOf(". ", CHUNK);
        if (cut < CHUNK * 0.5) cut = CHUNK;
        parts.push(rest.slice(0, cut + 1));
        rest = rest.slice(cut + 1);
    }
    if (rest.trim()) parts.push(rest);
    return parts;
}

async function translateAll(text, lang) {
    const out = [];
    for (const part of chunkText(text)) {
        try {
            out.push(await groqTranslate(part, lang));
        } catch (error) {
            console.error("[translate] Groq failed, trying fallback:", error.message);
            out.push(await googleFallback(part, lang));
        }
    }
    return out.join("\n");
}

// Text from whatever was replied to: words, photo, document or voice note
async function sourceText(context) {
    const { event, sock } = context;
    const media = findMedia(event);
    if (media) {
        if (media.kind === "image") {
            if (!groqKey()) throw new Error("Reading text from images needs the Groq key");
            const buffer = await downloadMedia(media, sock, 8 * 1024 * 1024);
            const dataUrl = await toImageUrl(buffer, media.mime);
            return describeImage(dataUrl, "Extract all the text in this image exactly as written, in reading order. Output only the text. If there is no text, describe the image in one sentence.");
        }
        if (media.kind === "document") {
            const buffer = await downloadMedia(media, sock);
            return extractText(buffer, { mime: media.mime, name: media.name });
        }
        if (media.kind === "audio") {
            const buffer = await downloadMedia(media, sock);
            return transcribe(buffer, media.mime || "audio/ogg");
        }
        if (media.kind === "video") throw new Error("I can't translate videos yet. Reply to a message, photo, document or voice note.");
    }
    return quotedTextOf(event);
}

export default {
    config: {
        name: "translate",
        aliase: ["tr", "tl"],
        description: "🌍 Translate anything into any language (reply to a message, photo, document or voice note).",
        category: "utility",
        role: 0,
        cooldown: 4,
        usage: "!tr [language] [text]  |  reply with !tr [language]"
    },

    onRun: async function (context) {
        const { event, args, message, sock } = context;
        const threadID = event.key.remoteJid;

        const hasSource = Boolean(findMedia(event) || quotedTextOf(event));
        const { lang, text: typed } = parseArgs(args || [], hasSource);

        if (!typed && !hasSource) {
            return message.reply(
                "🌍 *Translate*\n\n" +
                    "• `!tr french Good morning` → type the text\n" +
                    "• Reply to ANY message with `!tr` → English\n" +
                    "• Reply with `!tr yoruba` (or `!tr zulu`, `!tr arabic`…) → that language\n" +
                    "• Works on replies to photos (reads the text), documents and voice notes\n\n" +
                    "I can translate into almost any language, including Bemba, Nyanja, Hausa, Igbo, Yoruba, Swahili, Zulu and Pidgin."
            );
        }

        try {
            let source = typed;
            if (!source) {
                await sock.sendMessage(threadID, { react: { text: "🌍", key: event.key } }).catch(() => {});
                source = (await sourceText(context)).trim();
            }
            if (!source) return message.reply("❌ I couldn't find any text to translate there.");

            let truncated = false;
            if (source.length > MAX_CHARS) { source = source.slice(0, MAX_CHARS); truncated = true; }

            const result = (await translateAll(source, lang)).trim();
            if (!result) return message.reply("❌ The translation came back empty. Please try again.");

            const header = `🌍 *Translation → ${lang}*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n`;
            const note = truncated ? "\n\n_Only the first part was translated (too long)._" : "";

            if (result.length > 3800) {
                await sock.sendMessage(threadID, {
                    document: Buffer.from(result, "utf8"),
                    mimetype: "text/plain",
                    fileName: `translation-${lang.toLowerCase().replace(/\W+/g, "-")}.txt`,
                    caption: `${header}The translation is long, so it is in this file.${note}`
                }, { quoted: event });
            } else {
                await sock.sendMessage(threadID, { text: header + result + note }, { quoted: event });
            }
        } catch (error) {
            console.error("[translate] error:", error.message);
            await message.reply(`❌ Translation failed: ${String(error.message).slice(0, 160)}`);
        }
    }
};