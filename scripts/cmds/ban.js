import { levels, policy, savePolicy } from "../../utils/policy.js";
import { rank } from "../../utils/access.js";
import { resolveTarget, targetContext } from "../../utils/targets.js";
import { panel } from "../../utils/menu.js";
export async function changeBan(context, flag, raw = context.args[0]) {
 const target = await resolveTarget(context,raw), actor = rank(context), subject = rank(targetContext(context,target));
 if (subject === levels.owner || actor <= subject) throw new Error("You can manage only users below your own access level.");
 const ids = new Set(policy().banned);
 for (const id of target.aliases) flag ? ids.add(id) : ids.delete(id);
 policy().banned=[...ids];savePolicy();
 for (const id of target.aliases) await context.setuserBanned(id,flag);
 return context.message.reply(panel(flag ? "User suspended" : "User restored", ["TARGET  "+target.label,"SCOPE   All chats and bot accounts","STATUS  "+(flag ? "BOT ACCESS DENIED" : "BOT ACCESS RESTORED")]));
}
export default {
 config:{name:"ban",access:"moderator",category:"control",usage:"ban <number|@number> [or reply]",description:"Suspend a lower-level user's bot access"},
 onRun: context => changeBan(context,true)
};
