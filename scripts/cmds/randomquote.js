import axios from "axios";

// Built-in quote pool — always available
const QUOTES = [
    { text: "The only way to do great work is to love what you do.", author: "Steve Jobs" },
    { text: "Success is not final, failure is not fatal — it is the courage to continue that counts.", author: "Winston Churchill" },
    { text: "The future belongs to those who believe in the beauty of their dreams.", author: "Eleanor Roosevelt" },
    { text: "It does not matter how slowly you go as long as you do not stop.", author: "Confucius" },
    { text: "Believe you can and you're halfway there.", author: "Theodore Roosevelt" },
    { text: "You are never too old to set another goal or to dream a new dream.", author: "C.S. Lewis" },
    { text: "Everything you've ever wanted is on the other side of fear.", author: "George Addair" },
    { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
    { text: "Don't watch the clock; do what it does. Keep going.", author: "Sam Levenson" },
    { text: "Act as if what you do makes a difference. It does.", author: "William James" }
];

export default {
    config: {
        name: "randomquote",
        cooldown: 5,
        aliase: ["quote", "inspire"],
        description: "✨ Get a random inspirational quote.",
        category: "utility",
        usage: "!randomquote"
    },

    async onRun({ sock, event }) {
        const chatId = event.key.remoteJid;

        // Try inspirobot image first
        try {
            const res = await axios.get("https://inspirobot.me/api?generate=true", { timeout: 8000 });
            const imageUrl = res.data?.trim();
            if (imageUrl && imageUrl.startsWith("http")) {
                await sock.sendMessage(chatId, {
                    image: { url: imageUrl },
                    caption: "✨ Stay inspired!"
                }, { quoted: event });
                return;
            }
        } catch (_) {}

        // Try quotable.io text quote
        try {
            const { data } = await axios.get("https://api.quotable.io/random", { timeout: 8000 });
            if (data?.content && data?.author) {
                await sock.sendMessage(chatId, {
                    text: `✨ *"${data.content}"*\n\n— ${data.author}`
                }, { quoted: event });
                return;
            }
        } catch (_) {}

        // Built-in fallback
        const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
        await sock.sendMessage(chatId, {
            text: `✨ *"${q.text}"*\n\n— ${q.author}`
        }, { quoted: event });
    }
};
