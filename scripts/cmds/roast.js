import axios from "axios";

console.log("[roast] v3 loaded — Groq-powered");

const GROQ_KEY = process.env.GROQ_API_KEY || "";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama3-8b-8192";

// Built-in fallbacks — always available
const SAFE_ROASTS = [
    "you have the confidence of someone who has never checked their own search history.",
    "you're like a cloud. When you disappear, it's a beautiful day.",
    "you bring everyone so much joy when you leave the group chat.",
    "you're proof that even autocorrect gives up sometimes.",
    "your Wi-Fi password is probably 'password123' and you're still proud of it.",
    "you type 'on my way' while still in bed.",
    "you're the reason the group chat goes silent.",
    "you'd lose a staring contest with a wall.",
    "you have main character energy, but in a very low-budget film.",
    "you walk into a room and the Wi-Fi gets weaker.",
    "you're not lazy, you're just on energy-saving mode permanently.",
    "you say 'five minutes' and mean 'see you next week'.",
    "your jokes have a 100% success rate, as long as the goal is silence.",
    "you're the human version of a 'low battery' notification.",
    "you read 'don't open' on a door and still try the handle.",
    "you promise to study tonight, and your textbook has heard that before.",
    "you arrive 'just now' but the group has been waiting an hour.",
    "you bring the vibes of a Monday morning to every Friday.",
    "you ask 'who's coming?' only after you've already decided not to.",
    "your phone is on 1% and so is your plan for today.",
    "you smell like a decision your parents regret.",
    "your personality has the same energy as dial-up internet.",
    "you're the type to Google your name and get zero results.",
    "your opinions are like your Wi-Fi — weak and unreliable.",
    "you could make a sloth look productive.",
    "your future is so dark your horoscope is written in invisible ink.",
    "your brain and your mouth are clearly not on speaking terms.",
    "you're the reason instructions say 'do not eat' on silica gel packets.",
    "you have the energy of a dead phone and the ambition of a parked car.",
    "even your imaginary friend unfollowed you."
];

const pickSafeRoast = () =>
    SAFE_ROASTS[Math.floor(Math.random() * SAFE_ROASTS.length)];

// Hard blocks — truly off-limits (slurs, self-harm, family attacks, body shaming)
const HARD_BLOCK =
    /\b(nigg\w*|fag\w*|retard\w*|rape\w*|suicide|kill\s*your|your\s*mom|your\s*mama|your\s*mother|your\s*father|your\s*family|fat\s+pig|ugly\s+b|worthless\s+piece)\b/i;

const isSafe = text =>
    text &&
    text.length <= 250 &&
    !HARD_BLOCK.test(text);

async function groqRoast() {
    if (!GROQ_KEY) return null;
    try {
        const { data } = await axios.post(
            GROQ_URL,
            {
                model: GROQ_MODEL,
                messages: [
                    {
                        role: "system",
                        content:
                            "You write vicious, savage, brutally funny roasts for a WhatsApp group. " +
                            "You are very nasty and creative — the roast should sting and make people laugh out loud. " +
                            "You are NOT allowed to: use slurs, insult someone's family, mother, father, religion, race, disability, body weight, or mention self-harm or death. " +
                            "Attack their personality, intelligence, dating life, ambition, hygiene, social skills, fashion sense, financial decisions, or laziness — anything that's fair game between friends. " +
                            "The nastier and wittier, the better."
                    },
                    {
                        role: "user",
                        content:
                            "Write ONE sharp, savage roast — maximum 30 words. " +
                            "Start with a lowercase verb or adjective so it flows after 'you '. " +
                            "No name, no quotes, no emojis. Just the roast text. " +
                            "Variety seed: " + Math.floor(Math.random() * 1000000)
                    }
                ],
                temperature: 1.1,
                max_tokens: 80
            },
            {
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${GROQ_KEY}`
                },
                timeout: 12000
            }
        );

        let text = data?.choices?.[0]?.message?.content;
        text = String(text || "").trim().replace(/^["'"'"]+|["'"'"]+$/g, "");
        if (isSafe(text)) return text;
        console.warn("[roast] Groq roast failed safety check, using fallback");
    } catch (error) {
        console.error("[roast] Groq failed:", error.response?.status || "", error.message);
    }
    return null;
}

async function evilInsultRoast() {
    try {
        const res = await axios.get(
            "https://evilinsult.com/generate_insult.php?lang=en&type=json",
            { timeout: 6000 }
        );
        const text = res.data?.insult?.trim();
        if (isSafe(text)) return text;
    } catch (error) {
        console.error("[roast] Evil Insult failed:", error.message);
    }
    return null;
}

async function getRoast() {
    return (await groqRoast()) || (await evilInsultRoast()) || pickSafeRoast();
}

export default {
    config: {
        name: "roast",
        cooldown: 5,
        aliase: ["burn", "flame", "toast"],
        description: "🔥 Get a savage, nasty roast (powered by Groq AI).",
        category: "fun",
        role: 0,
        usage: "!roast [@tag]"
    },

    onRun: async function ({ sock, event, args, senderID }) {
        const threadID = event.key.remoteJid;
        const mention =
            event.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];

        const targetID = mention || senderID;
        const targetName = `@${String(targetID).split("@")[0]}`;

        const roast = await getRoast();

        await sock.sendMessage(
            threadID,
            {
                text: `🔥 ${targetName}, ${roast}`,
                mentions: [targetID]
            },
            { quoted: event }
        );
    }
};
