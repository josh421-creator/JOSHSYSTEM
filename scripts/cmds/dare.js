import { runTod } from "../../utils/todgame.js";

export default {
    config: {
        name: "dare",
        description: "🎭 Get a dare (add spicy for the flirty level)",
        category: "game",
        role: 0,
        cooldown: 3,
        usage: "!dare [spicy]"
    },
    onRun: context => runTod({ ...context, args: ["dare", ...(context.args || [])] })
};