// !play is the same download engine as !sing.
import sing from "./sing.js";

export default {
    config: {
        name: "play",
        description: "🎵 Search and play audio from YouTube",
        role: 0,
        category: "media",
        maintainer: "Josh",
        cooldown: 10,
        usage: "!play <song name or YouTube URL>"
    },
    onRun: context => sing.onRun(context)
};