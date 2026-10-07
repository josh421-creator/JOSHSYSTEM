import { panel } from "../../utils/menu.js";
export default {
    config: {
        name: "poll",
        description: "Create a group poll.",
        category: "group"
    },
    onRun: async function ({ sock, event, args, threadID }) {
        const query = args.join(" ").split("|");
        const question = query[0];
        const options = query.slice(1);

        if (!question || options.length < 2) return sock.sendMessage(threadID, { text: panel("Poll / Compose", ["!poll Question|Option1|Option2", "Example: !poll Deploy today?|Yes|No"]) });

        await sock.sendMessage(threadID, {
            poll: {
                name: question,
                values: options,
                selectableCount: 1
            }
        });
    }
};
