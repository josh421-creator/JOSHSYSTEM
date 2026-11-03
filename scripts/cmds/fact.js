import axios from "axios";

const FACT_APIS = [
    async () => {
        const { data } = await axios.get("https://api.popcat.xyz/fact", { timeout: 8000 });
        if (!data?.fact) throw new Error("No fact");
        return data.fact;
    },
    async () => {
        const { data } = await axios.get("https://uselessfacts.jsph.pl/api/v2/facts/random?language=en", { timeout: 8000 });
        if (!data?.text) throw new Error("No fact");
        return data.text;
    },
    async () => {
        const { data } = await axios.get("https://api.api-ninjas.com/v1/facts", {
            headers: { "X-Api-Key": "Ny4Jp1FHajCfBhlLjWYQOA==r90HgwbJiY5f0x4P" },
            timeout: 8000
        });
        if (!data?.[0]?.fact) throw new Error("No fact");
        return data[0].fact;
    }
];

const BUILT_IN_FACTS = [
    "Honey never spoils — archaeologists found 3000-year-old honey in Egyptian tombs that was still perfectly edible.",
    "A day on Venus is longer than a year on Venus.",
    "Bananas are slightly radioactive because they contain potassium-40.",
    "The average person walks the equivalent of three times around the world in a lifetime.",
    "Octopuses have three hearts, blue blood, and nine brains — one central brain and one mini-brain per tentacle.",
    "The Eiffel Tower can grow by up to 15 cm during summer due to thermal expansion.",
    "A group of flamingos is called a flamboyance.",
    "Cleopatra lived closer in time to the Moon landing than to the construction of the Great Pyramid.",
    "Water can boil and freeze at the same time — this is called the Triple Point.",
    "Sharks are older than trees. Sharks have existed for ~450 million years; trees only ~350 million."
];

export default {
    config: {
        name: "fact",
        aliases: ["facts"],
        version: "2.0",
        countDown: 15,
        role: 0,
        description: "🤓 Get a random interesting fact",
        category: "fun",
        usage: "!fact"
    },

    onRun: async function ({ message }) {
        let fact = null;
        for (const api of FACT_APIS) {
            try { fact = await api(); break; } catch (_) {}
        }
        if (!fact) {
            fact = BUILT_IN_FACTS[Math.floor(Math.random() * BUILT_IN_FACTS.length)];
        }
        return message.reply(`🤓 *Did You Know?*\n\n${fact}`);
    }
};
