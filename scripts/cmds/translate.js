import axios from "axios";

/* ─── language code → friendly name ─────────────────────────────── */
const LANG_NAMES = {
    af:"Afrikaans",am:"Amharic",ar:"Arabic",az:"Azerbaijani",be:"Belarusian",
    bg:"Bulgarian",bn:"Bengali",bs:"Bosnian",ca:"Catalan",ceb:"Cebuano",
    co:"Corsican",cs:"Czech",cy:"Welsh",da:"Danish",de:"German",el:"Greek",
    en:"English",eo:"Esperanto",es:"Spanish",et:"Estonian",eu:"Basque",fa:"Persian",
    fi:"Finnish",fr:"French",fy:"Western Frisian",ga:"Irish",gd:"Scots Gaelic",
    gl:"Galician",gu:"Gujarati",ha:"Hausa",haw:"Hawaiian",hi:"Hindi",hmn:"Hmong",
    hr:"Croatian",ht:"Haitian Creole",hu:"Hungarian",hy:"Armenian",id:"Indonesian",
    ig:"Igbo",is:"Icelandic",it:"Italian",iw:"Hebrew",ja:"Japanese",jw:"Javanese",
    ka:"Georgian",kk:"Kazakh",km:"Khmer",kn:"Kannada",ko:"Korean",ku:"Kurdish",
    ky:"Kyrgyz",la:"Latin",lb:"Luxembourgish",lo:"Lao",lt:"Lithuanian",lv:"Latvian",
    mg:"Malagasy",mi:"Maori",mk:"Macedonian",ml:"Malayalam",mn:"Mongolian","mr":"Marathi",
    ms:"Malay",mt:"Maltese",my:"Myanmar (Burmese)",ne:"Nepali",nl:"Dutch",no:"Norwegian",
    ny:"Chichewa",or:"Odia",pa:"Punjabi",pl:"Polish",ps:"Pashto",pt:"Portuguese",
    ro:"Romanian",ru:"Russian",rw:"Kinyarwanda",sd:"Sindhi",si:"Sinhala",sk:"Slovak",
    sl:"Slovenian",sm:"Samoan",sn:"Shona",so:"Somali",sq:"Albanian",sr:"Serbian",
    st:"Sesotho",su:"Sundanese",sv:"Swedish",sw:"Swahili",ta:"Tamil",te:"Telugu",
    tg:"Tajik",th:"Thai",tl:"Filipino",tr:"Turkish",uk:"Ukrainian",ur:"Urdu",
    ug:"Uyghur",uz:"Uzbek",vi:"Vietnamese",xh:"Xhosa",yi:"Yiddish",yo:"Yoruba",
    zh:"Chinese","zh-TW":"Chinese (Traditional)",zu:"Zulu",
    // extras commonly requested
    yo:"Yoruba",ha:"Hausa",ig:"Igbo"
};

const langName = code => LANG_NAMES[code] || code.toUpperCase();

export default {
    config: {
        name: "translate",
        aliase: ["tr", "tl"],
        description: "🌍 Translate text to any language using Google Translate.",
        category: "utility",
        role: 0,
        usage: "!tr [lang-code] [text]  |  reply to a message with !tr [lang-code]"
    },

    onRun: async function ({ sock, event, args, message }) {
        const threadID = event.key.remoteJid;

        if (!args || args.length === 0) {
            return message.reply(
                "🌍 *Translate* — Usage:\n" +
                "`!tr [code] [text]`  or reply to a message with `!tr [code]`\n\n" +
                "Examples:\n" +
                "• `!tr es Hello world` → Spanish\n" +
                "• `!tr fr` (replying to a message) → French\n" +
                "• `!tr zh Hello` → Chinese\n\n" +
                "Common codes: en · es · fr · de · pt · ar · hi · yo · ha · ig · sw · zh · ru · ja · ko"
            );
        }

        // First argument is always the language code
        const targetLang = args[0].toLowerCase();
        let textToTranslate = args.slice(1).join(" ").trim();

        // If no inline text, fall back to quoted / replied message
        if (!textToTranslate) {
            const quoted =
                event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            if (quoted) {
                textToTranslate =
                    quoted.conversation ||
                    quoted.extendedTextMessage?.text ||
                    quoted.imageMessage?.caption ||
                    quoted.videoMessage?.caption ||
                    "";
            }
        }

        if (!textToTranslate) {
            return message.reply(
                "❌ Please provide the text to translate, or reply to a message with `!tr [code]`."
            );
        }

        try {
            const url =
                `https://translate.googleapis.com/translate_a/single` +
                `?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t` +
                `&q=${encodeURIComponent(textToTranslate)}`;

            const res = await axios.get(url, { timeout: 10000 });

            // res.data[0] is an array of [translated, original, ...] chunks
            const translation = res.data[0]
                .filter(item => item && item[0])
                .map(item => item[0])
                .join("");

            // Detected source language (index 2 of the root array)
            const detectedCode = res.data[2] || "auto";
            const detectedName = langName(detectedCode);
            const targetName = langName(targetLang);

            const response =
                `🌍 *Translation*\n` +
                `🔤 From: ${detectedName}  →  To: ${targetName}\n` +
                `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
                `${translation}`;

            await sock.sendMessage(threadID, { text: response }, { quoted: event });
        } catch (error) {
            console.error("[translate] error:", error.message);
            await message.reply(
                "❌ Translation failed.\n" +
                "Make sure the language code is correct (e.g., en, es, fr, ar, yo, ha, zh).\n" +
                "The text might also be too long — try a shorter snippet."
            );
        }
    }
};