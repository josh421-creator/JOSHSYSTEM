export default {
    config: {
        name: "cs250",
        description: "Start a C++ (CS 250) quiz directly.",
        category: "games",
        usage: "*cs250"
    },

    onRun: async function (context) {
        const quizCommand = global.client.commands.get("quiz");
        context.args = ["cs250"];
        return await quizCommand.onRun(context);
    }
};
