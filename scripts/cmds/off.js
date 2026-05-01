export default {
  config: {
    name: "off",
    description: "Disable the bot in the current chat",
    usage: "*off",
    role: 1,
    category: "admin"
  },
  onRun: async ({ threadID, message, setgroupBanned }) => {
    await setgroupBanned(threadID, true);
    await message.reply("✅ The bot has been disabled in this chat. Only admins can re-enable it using *on.");
  }
};
