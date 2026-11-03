import axios from "axios";

const JOKE_APIS = [
    // Primary — official joke API
    async () => {
        const { data } = await axios.get(
            "https://official-joke-api.appspot.com/random_joke",
            { timeout: 8000 }
        );
        if (!data?.setup || !data?.punchline) throw new Error("Bad response");
        return { setup: data.setup, punchline: data.punchline };
    },
    // Fallback 1 — JokeAPI
    async () => {
        const { data } = await axios.get(
            "https://v2.jokeapi.dev/joke/Any?type=twopart&blacklistFlags=nsfw,racist,sexist",
            { timeout: 8000 }
        );
        if (!data?.setup || !data?.delivery) throw new Error("Bad response");
        return { setup: data.setup, punchline: data.delivery };
    }
];

export default {
    config: {
        name: "joke",
        description: "😂 Get a random joke",
        role: 0,
        category: "fun",
        maintainer: "Josh",
        usage: "!joke"
    },

    async onRun({ sock, event, threadID, message }) {
        let joke = null;
        for (const api of JOKE_APIS) {
            try {
                joke = await api();
                break;
            } catch (_) {}
        }

        if (!joke) {
            // Built-in fallbacks
            const fallbacks = [
                { setup: "Why don't scientists trust atoms?", punchline: "Because they make up everything!" },
                { setup: "I told my wife she was drawing her eyebrows too high.", punchline: "She looked surprised." },
                { setup: "Why did the scarecrow win an award?", punchline: "Because he was outstanding in his field!" },
                { setup: "I'm reading a book about anti-gravity.", punchline: "It's impossible to put down!" }
            ];
            joke = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        }

        await sock.sendMessage(
            threadID,
            {
                text:
                    `😂 *JOKE TIME*\n\n` +
                    `🎤 *Setup:* ${joke.setup}\n\n` +
                    `🥁 *Punchline:* ${joke.punchline}`
            },
            { quoted: event }
        );
    }
};
