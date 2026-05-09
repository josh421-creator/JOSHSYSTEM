export default {
  config: {
    name: "on",
    description: "Enable the bot in the current chat",
    usage: "*on",
    role: 2,
    category: "admin"
  },
  onRun: async ({ threadID, message, setgroupBanned }) => {
    await setgroupBanned(threadID, false);
    await message.reply("✅ The bot has been enabled in this chat.");
  }
};
