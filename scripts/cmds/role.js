import { levels, policy, savePolicy } from "../../utils/policy.js";
import { rank, roleName } from "../../utils/access.js";
import { resolveTarget, targetContext } from "../../utils/targets.js";
import { panel } from "../../utils/menu.js";
export async function setRole(context, raw, level) {
 if (!Object.hasOwn(levels, level) || level === "owner") throw new Error("Choose user, trusted, moderator or admin. Owner is configured on the host.");
 const target = await resolveTarget(context, raw);
 if (rank(targetContext(context,target)) === levels.owner) throw new Error("The owner cannot be demoted.");
 for (const id of target.aliases) policy().users[id] = level;
 savePolicy();
 return context.message.reply(panel("Role assigned", ["TARGET  " + target.label, "LEVEL   " + level.toUpperCase(), "SCOPE   All linked bot accounts"]));
}
export default {
 config: { name: "role", role: 3, category: "control", usage: "role <number> <user|trusted|moderator|admin> | role list", description: "Assign a number a persistent access level" },
 async onRun(context) {
  if (context.args[0] === "list") return context.message.reply(panel("Access registry",
   Object.entries(policy().users).map(([id,level])=>id.split("@")[0]+" · "+level.toUpperCase()), "Owner → Admin → Moderator → Trusted → User"));
  if (!context.args[1]) return context.message.reply(panel("Role syntax", ["!role 260XXXXXXXXX trusted", "!role 260XXXXXXXXX moderator", "!role 260XXXXXXXXX admin", "!role 260XXXXXXXXX user"]));
  return setRole(context, context.args[0], context.args[1].toLowerCase());
 }
};
