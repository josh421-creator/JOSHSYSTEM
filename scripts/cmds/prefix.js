export default {
 config: { name: "prefix", description: "Show the fixed command prefix", usage: "prefix", role: 0, category: "utility", maintainer: "Josh" },
 onRun: ({ message }) => message.reply("Josh System uses !. Examples: !help, !balance, !quiz.")
};
