/**
 * truthordare.js - Truth or Dare for chats and groups.
 *
 *   !tod                    help
 *   !tod truth              a truth question
 *   !tod dare               a dare
 *   !tod random             truth or dare, picked for you
 *   !tod spin               (groups) picks a random member and gives them a truth or a dare
 *   !tod truth spicy        flirty / embarrassing level (still PG-13)
 *   !tod ai dare            a fresh one written by the AI (needs the Groq key)
 */
import { askText, groqKey } from "./ai.js";
import { normalizeId } from "./access.js";

console.log("[todgame] v2 loaded");

const CHILL = {
    truth: [
        "What's the most embarrassing thing that has ever happened to you in public?",
        "What's a lie you told that you still feel bad about?",
        "What's the last thing you searched on your phone?",
        "Who in this chat would you trust with your biggest secret?",
        "What's the worst gift you've ever received?",
        "What's your most irrational fear?",
        "What's the silliest thing you've ever cried about?",
        "Have you ever pretended to be sick to skip something? What was it?",
        "What's your most unpopular opinion?",
        "What's the most childish thing you still do?",
        "What's the longest you've gone without showering?",
        "What's a talent you have that nobody knows about?",
        "Who was your first crush, and what happened?",
        "What's the biggest risk you've ever taken?",
        "What app do you waste the most time on?",
        "What's the worst thing you've ever said to a friend?",
        "If you had to delete one app forever, which one?",
        "What's something you're secretly really good at?",
        "What's your biggest regret from school?",
        "What's the most trouble you ever got into?",
        "Which person in this chat do you know the least, and what would you ask them?",
        "What's the weirdest dream you remember?",
        "What's a habit of yours that you know is annoying?",
        "Have you ever stalked someone's profile for hours? Whose?",
        "What's the most expensive thing you've ever broken?",
        "What would you do if you were invisible for a day?",
        "What's your biggest insecurity?",
        "Who do you text the most and why?",
        "What's the most embarrassing song on your playlist?",
        "What's one thing you'd change about yourself if you could?"
    ],
    dare: [
        "Send a voice note singing the chorus of your favourite song.",
        "Change your WhatsApp status to 'I lost a dare' for 1 hour.",
        "Send the 5th photo in your gallery (nothing private!).",
        "Talk in a funny accent for the next 5 messages.",
        "Send a voice note laughing for 10 seconds straight.",
        "Text the 3rd contact in your list 'I just realised pineapple belongs on pizza'.",
        "Write a two-line poem about the person above you in the chat.",
        "Send a selfie making your silliest face.",
        "Do 15 push-ups and send proof.",
        "Speak only in questions for the next 5 minutes.",
        "Send a voice note saying a tongue twister three times fast.",
        "Change your profile picture to a meme chosen by the group for 30 minutes.",
        "Describe your day using only emojis.",
        "Send a voice note doing your best impression of a famous person.",
        "Let the group choose a nickname for you and use it for the next hour.",
        "Type your next 3 messages with your eyes closed.",
        "Rap your name in a voice note.",
        "Send the last meme you saved.",
        "Say something nice about every person who has spoken in this chat today.",
        "Do your best dance and send a short video (keep it clean!).",
        "Write a mini love letter to your favourite food.",
        "Send a voice note telling a joke. The group votes on whether it was funny.",
        "Add a silly emoji after every sentence you type for the next 10 minutes.",
        "Reveal your screen time for yesterday.",
        "Send a voice note reading your last text message in a dramatic movie-trailer voice."
    ]
};

const SPICY = {
    truth: [
        "What's the most romantic thing someone has done for you?",
        "What's your biggest turn-on in a personality?",
        "Who in this chat would you most likely go on a date with?",
        "What's the cheesiest pickup line you've ever used or heard?",
        "Have you ever had a crush on a friend's sibling?",
        "What's the worst date you've ever been on?",
        "What's the first thing you notice about someone you like?",
        "Have you ever sent a text to the wrong person? What was in it?",
        "What's your idea of a perfect date?",
        "What's the longest you've ever kept a crush secret?",
        "What's one green flag and one red flag you look for?",
        "Who was your most awkward almost-relationship?",
        "What's the most flirty thing you've ever said?",
        "What's your love language?",
        "Have you ever liked someone who you shouldn't have?"
    ],
    dare: [
        "Send your best pickup line to the group.",
        "Compliment the last person who texted in this chat in the smoothest way you can.",
        "Write a 3-line love poem for someone in this chat (keep it classy).",
        "Voice note: say 'good morning, beautiful/handsome' in your most charming voice.",
        "Tell the group what your dream date looks like in exactly 3 sentences.",
        "Send a flirty emoji combo to someone here and explain it.",
        "Give a rating out of 10 to the last 3 profile pictures in this chat (kindly!).",
        "Do a slow dramatic voice note reading 'Roses are red' with your own ending.",
        "Tell the group your best rizz line and let them rate it.",
        "Confess something harmless you've been wanting to tell someone here.",
        "Send a voice note saying someone's name like it's a movie title.",
        "Text a friend outside this chat: 'I was thinking about you' and share their reply (if they're cool with it)."
    ]
};

const recent = new Map(); // chat -> recently used prompts

function pick(chat, list) {
    const used = recent.get(chat) || [];
    const fresh = list.filter(x => !used.includes(x));
    const pool = fresh.length ? fresh : list;
    const choice = pool[Math.floor(Math.random() * pool.length)];
    recent.set(chat, [...used, choice].slice(-25));
    return choice;
}

async function aiPrompt(kind, level) {
    return askText({
        system: "You write Truth or Dare prompts for a WhatsApp group of young adults. Keep it fun, creative and safe: nothing sexual or explicit, nothing dangerous, illegal, humiliating about body/race/religion, and nothing that exposes other people's private info. Output ONLY the prompt, one sentence.",
        user: `Write ONE ${level === "spicy" ? "flirty or embarrassing (PG-13)" : "funny, light"} ${kind}. Random seed: ${Math.floor(Math.random() * 100000)}`,
        maxTokens: 80, temperature: 1.0
    });
}

export async function runTod({ sock, event, args, threadID, message }) {
        const words = args.map(a => a.toLowerCase());
        const useAi = words.includes("ai");
        const spin = words.includes("spin");
        const level = words.includes("spicy") || words.includes("flirty") ? "spicy" : "chill";

        let kind = words.find(w => ["truth", "t"].includes(w)) ? "truth"
            : words.find(w => ["dare", "d"].includes(w)) ? "dare" : null;
        const wantsRandom = words.includes("random") || words.includes("r") || spin;

        if (!kind && !wantsRandom) {
            return message.reply(
                "🎭 *Truth or Dare*\n\n" +
                "• *!tod truth* → a truth question\n" +
                "• *!tod dare* → a dare\n" +
                "• *!tod random* → I pick for you\n" +
                "• *!tod spin* → (groups) I pick a random member + truth or dare\n" +
                "• add *spicy* for the flirty level, e.g. *!tod truth spicy*\n" +
                "• *!tod ai dare* → a fresh one written by AI\n\n" +
                "Play fair: if you chicken out, the group picks your punishment 😈"
            );
        }
        if (!kind) kind = Math.random() < 0.5 ? "truth" : "dare";

        let prompt = null;
        if (useAi && groqKey()) {
            try { prompt = (await aiPrompt(kind, level)).replace(/^["'\s]+|["'\s]+$/g, ""); } catch (error) { prompt = null; }
        }
        if (!prompt) prompt = pick(`${threadID}:${level}:${kind}`, (level === "spicy" ? SPICY : CHILL)[kind]);

        const icon = kind === "truth" ? "🗣️" : "🔥";
        let target = "";
        let mentions = [];

        if (spin && threadID.endsWith("@g.us")) {
            try {
                const meta = await sock.groupMetadata(threadID);
                const mine = normalizeId(sock.user?.id), lid = normalizeId(sock.user?.lid);
                const players = (meta.participants || []).filter(p => {
                    const n = normalizeId(p.id);
                    return n !== mine && n !== lid;
                });
                if (players.length) {
                    const chosen = players[Math.floor(Math.random() * players.length)];
                    mentions = [chosen.id];
                    target = `🎯 *Spin landed on* @${normalizeId(chosen.id)}\n\n`;
                }
            } catch (error) { /* just give the prompt */ }
        } else if (spin) {
            target = "🎯 *Spin:* it's you!\n\n";
        }

        return sock.sendMessage(threadID, {
            text:
                `🎭 *TRUTH OR DARE* · ${kind.toUpperCase()}${level === "spicy" ? " · 🌶️ spicy" : ""}\n\n` +
                target + `${icon} ${prompt}\n\n` +
                `_Next one: !tod ${kind}${level === "spicy" ? " spicy" : ""} · !tod random_`,
            mentions
        }, { quoted: event });
}