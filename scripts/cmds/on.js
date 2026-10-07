import { setChatEnabled } from "../../utils/policy.js";
import { panel } from "../../utils/menu.js";
export default {
 config: { name: "on", aliases: ["enable"], chatControl: true, role: 0, category: "control", usage: "on", description: "Enable commands in this chat" },
 onRun: async context => { setChatEnabled(context, true); await context.setgroupBanned(context.threadID, false);
  return context.message.reply(panel("Chat enabled", ["STATUS  ACTIVE", "SCOPE   This chat only", "INPUT   Valid !commands", "Unknown or unauthorized input stays silent."])); }
};
