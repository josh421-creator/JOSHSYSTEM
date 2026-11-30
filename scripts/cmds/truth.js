import { runTod } from "../../utils/todgame.js";

export default {
    config: {
        name: "truth",
        description: "🎭 Get a truth (add spicy for the flirty level)",
        category: "game",
        role: 0,
        cooldown: 3,
        usage: "!truth [spicy]"
    },
    onRun: context => runTod({ ...context, args: ["truth", ...(context.args || [])] })
};