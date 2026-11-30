import { panel } from "../../utils/menu.js";
import axios from "axios";

export default {
    config: {
        name: "tod",
        aliase: ["truthordare", "todgame"],
        description: "Play Truth or Dare.",
        category: "fun"
    },
    onRun: async function ({ sock, event, font }) {
        const type = event.message?.conversation?.toLowerCase().includes("truth") ? "truth" : "dare";
        try {
            const res = await axios.get(`https://api.truthordarebot.xyz/v1/${type}`);
            await sock.sendMessage(event.key.remoteJid, { text: panel("Truth or dare / " + type, [res.data.question]) }, { quoted: event });
        } catch (e) {
            sock.sendMessage(event.key.remoteJid, { text: "Game server is down." });
        }
    }
};
