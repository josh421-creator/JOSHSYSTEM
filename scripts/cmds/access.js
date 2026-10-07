import { levels, policy, savePolicy } from "../../utils/policy.js";
import { minimumLevel } from "../../utils/access.js";
import { panel } from "../../utils/menu.js";
export default {
 config: { name: "access", role: 3, category: "control", usage: "access command <command> <user|trusted|moderator|admin|owner|reset>", description: "Raise command access requirements" },
 onRun: context => {
  const [action,name,level] = context.args;
  if (action !== "command" || !name || !level) return context.message.reply(panel("Command policy", ["!access command quiz trusted", "!access command broadcast owner", "!access command quiz reset", "Built-in security requirements cannot be lowered."]));
  const command = global.client.commands.get(name.replace(/^!/,"").toLowerCase()) || global.client.aliases.get(name.replace(/^!/,"").toLowerCase());
  if (!command) return;
  if (level === "reset") delete policy().commandLevels[command.config.name];
  else { if (!Object.hasOwn(levels,level)) throw new Error("Unknown access level."); policy().commandLevels[command.config.name]=level; }
  savePolicy();
  const effective = Object.keys(levels).find(x=>levels[x]===minimumLevel(command));
  return context.message.reply(panel("Policy updated", ["COMMAND !"+command.config.name, "MINIMUM "+effective.toUpperCase()]));
 }
};
