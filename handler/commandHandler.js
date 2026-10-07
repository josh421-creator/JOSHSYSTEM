import { authorize } from "../utils/access.js";
export default async function handler(context) {
 const { commandName, message, senderID } = context;
 const command = global.client.commands.get(commandName.toLowerCase()) || global.client.aliases.get(commandName.toLowerCase());
 if (!command) return;
 if (!await authorize(command, context)) return message.reply("Access denied. This command requires the appropriate owner or admin rights.");
 const now = Date.now(), key = `${context.sock.user.id}_${senderID}_${command.config.name}`;
 const cooldowns = global.client.cooldowns, until = cooldowns.get(key) || 0;
 if (until > now) return message.reply(`Please wait ${Math.ceil((until - now) / 1000)} seconds.`);
 const seconds = command.config.cooldown ?? command.config.countDown ?? command.config.countdown ?? 0;
 if (seconds > 0) cooldowns.set(key, now + seconds * 1000);
 for (const [id, expiry] of cooldowns) if (expiry <= now) cooldowns.delete(id);
 if (command.onLoad) await command.onLoad(context);
 return command.onRun(context);
}
