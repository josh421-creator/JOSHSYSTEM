import { setChatEnabled } from "../../utils/policy.js";
import { panel } from "../../utils/menu.js";
export default {
 config: { name: "off", aliases: ["disable"], chatControl: true, role: 0, category: "control", usage: "off", description: "Disable commands in this chat" },
 onRun: context => { setChatEnabled(context, false); return context.message.reply(panel("Chat disabled", ["STATUS  SILENT", "SCOPE   This chat only", "RESTORE !on"], "Josh System · Access control")); }
};
