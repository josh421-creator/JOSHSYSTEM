import { authorize } from "../utils/access.js";
export default async function handler(context) {
 const { commandName, message, senderID } = context;
 const command = global.client.commands.get(commandName.toLowerCase()) || global.client.aliases.get(commandName.toLowerCase());
 if (!command) return;
 if (!await authorize(command, context)) return;
 const now = Date.now(), key = `${context.sock.user.id}_${senderID}_${command.config.name}`;
 const cooldowns = global.client.cooldowns, until = cooldowns.get(key) || 0;
 if (until > now) return message.reply(`⏳ Wait ${Math.ceil((until - now) / 1000)}s before using !${command.config.name} again.`);
 const seconds = command.config.cooldown ?? command.config.countDown ?? command.config.countdown ?? 0;
 if (seconds > 0) cooldowns.set(key, now + seconds * 1000);
 // Prune expired cooldowns periodically
 if (cooldowns.size > 200) for (const [id, expiry] of cooldowns) if (expiry <= now) cooldowns.delete(id);
 try {
  if (command.onLoad) await command.onLoad(context);
  return await command.onRun(context);
 } catch (error) {
  context.log?.error?.(`[${command.config.name}] ${error.message}`);
  throw error; // let messageHandler handle it
 }
}
