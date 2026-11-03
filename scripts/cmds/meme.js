import axios from "axios";

const MEME_APIS = [
    // Primary
    async () => {
        const { data } = await axios.get("https://meme-api.com/gimme", { timeout: 10000 });
        if (!data?.url || !data?.title) throw new Error("Bad response");
        return { title: data.title, url: data.url, subreddit: data.subreddit, postLink: data.postLink };
    },
    // Fallback — Reddit r/memes JSON
    async () => {
        const { data } = await axios.get(
            "https://www.reddit.com/r/memes/random/.json",
            { headers: { "User-Agent": "JoshBot/1.0" }, timeout: 10000 }
        );
        const post = data?.[0]?.data?.children?.[0]?.data;
        if (!post?.url_overridden_by_dest) throw new Error("Bad response");
        return {
            title: post.title,
            url: post.url_overridden_by_dest,
            subreddit: "memes",
            postLink: `https://reddit.com${post.permalink}`
        };
    }
];

export default {
    config: {
        name: "meme",
        description: "😂 Get a random meme from Reddit",
        role: 0,
        category: "fun",
        maintainer: "Josh",
        usage: "!meme"
    },

    async onRun({ sock, event, threadID, message }) {
        let meme = null;
        for (const api of MEME_APIS) {
            try { meme = await api(); break; } catch (_) {}
        }

        if (!meme) {
            return message.reply("❌ Couldn't fetch a meme right now. Try again later.");
        }

        const caption =
            `🖼️ *${meme.title}*\n\n` +
            `📌 r/${meme.subreddit}\n` +
            `🔗 ${meme.postLink}`;

        try {
            await sock.sendMessage(threadID, {
                image: { url: meme.url },
                caption
            }, { quoted: event });
        } catch (_) {
            // Some posts are videos or gifs — send as document fallback
            await message.reply(`🖼️ ${meme.title}\n🔗 ${meme.url}`);
        }
    }
};
