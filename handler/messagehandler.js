import commandHandler from "./commandHandler.js";
import handleOnReply from "./handleOnReply.js";
import handleOnChat from "./handleonChat.js";
import { handleDatabase, setgroupBanned, setuserBanned } from "./handleDatabase.js";
import db, { getGroupData, getTable, getUserData, saveTable, dataCache } from "../utils/data.js";
import { authorize, isAccountAdmin, normalizeId, senderIds } from "../utils/access.js";
export default async function messageHandler({ font, sock, event, log, proto }) {
 const threadID = event.key.remoteJid;
 if (!threadID || threadID === "status@broadcast") return;
 const msg = event.message?.ephemeralMessage?.message || event.message?.viewOnceMessage?.message || event.message;
 if (!msg) return;
 const text = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || msg.videoMessage?.caption || "";
 // Only an explicit ! message can activate commands or interactive replies.
 if (!text.startsWith("!")) return;
 const input = text.slice(1).trim();
 if (!input) return;
 const myNumber = normalizeId(sock.user.id);
 const senderID = event.key.fromMe ? (sock.user.lid ? normalizeId(sock.user.lid) + "@lid" : myNumber + "@s.whatsapp.net") : (event.key.participant || threadID);
 const account = global.client.accountSettings[myNumber] || {};
 const admins = myNumber === global.client.mainNumber ? global.client.config.admins : (account.admins || []);
 const message = {
  send: form => sock.sendMessage(threadID, { text: form }),
  reply: form => sock.sendMessage(threadID, { text: form }, { quoted: event }),
  edit: (form, data) => sock.sendMessage(threadID, { text: form, edit: data.key }),
  react: (emoji, data) => sock.sendMessage(threadID, { react: { text: emoji, key: data.key } }),
  unsend: data => sock.sendMessage(threadID, { delete: data.key })
 };
 const context = { sock, event: { ...event, message: msg }, threadID, senderID, message, font, proto, admins,
  prefix: "!", log, dataCache, saveTable, getTable, getUserData, getGroupData, setgroupBanned, setuserBanned,
  bot: { user: (id, action) => sock.updateBlockStatus(id, action), leave: id => sock.groupLeave(id) } };
 try {
  const admin = isAccountAdmin(context);
  if (global.client.config.private && !admin) return;
  if (global.client.config.whitelist.status && !admin &&
   !global.client.config.whitelist.ids.some(id => senderIds(context).has(normalizeId(id)))) return;
  if (await db.isUserBanned(senderID) && !admin) return;
  const [name, ...args] = input.split(/\s+/), commandName = name.toLowerCase();
  if (await db.isGroupBanned(threadID) && !admin && commandName !== "on") return;
  const stanzaId = msg.extendedTextMessage?.contextInfo?.stanzaId;
  const pending = stanzaId && global.client.replies.get(stanzaId);
  if (pending?.commandName) {
   if (global.client.pausedAccounts.has(myNumber) && pending.commandName !== "manager") return;
   const command = global.client.commands.get(pending.commandName.toLowerCase());
   if (!command || !await authorize(command, context)) return;
   if (pending.owner && pending.owner !== myNumber) return;
   if (pending.author && !senderIds(context).has(normalizeId(pending.author))) return;
   if (pending.senderID && !senderIds(context).has(normalizeId(pending.senderID))) return;
   await handleOnReply({ ...context, args: input });
   return;
  }
  if (global.client.pausedAccounts.has(myNumber) && !["manager", "mng", "acc"].includes(commandName)) return;
  await handleDatabase(context);
  const command = global.client.commands.get(commandName) || global.client.aliases.get(commandName);
  if (!command) return message.reply("Unknown command. Send !help for Josh System commands.");
  await commandHandler({ ...context, commandName, args });
  await handleOnChat({ ...context, args: text });
 } catch (error) {
  log.error(`Command failed: ${error.message}`);
  await message.reply("Josh System could not complete that command. Check the server logs.");
 }
}
