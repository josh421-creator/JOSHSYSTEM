import { setRole } from "./role.js";
import { panel } from "../../utils/menu.js";
import { normalizeId } from "../../utils/access.js";

export default {
 config: {
  name: "manager", aliases: ["mng", "acc"], maintainer: "Josh", cooldown: 5,
  role: 3, category: "control", usage: "!manager",
  description: "Link accounts and manage session state"
 },
 async onRun({ sock, message, senderID }) {
  const targetNum = normalizeId(sock.user.id);
  const sent = await message.reply(panel("Account control", [
   `ACCOUNT  ${targetNum} · ${targetNum === global.client.mainNumber ? "PRIMARY" : "LINKED"}`,
   "ACCESS   OWNER", "",
   "01  Link an account", "02  Command prefix", "03  Delegate administrator",
   "04  Session status", "05  Pause / resume", "06  Sign out", "",
   "Reply to this menu with !1–!6."
  ], "Josh System · Session control"));
  global.client.replies.set(sent.key.id, { commandName: "manager", author: senderID, step: "main_menu", targetNum });
 },
 async onReply(context) {
  const { sock, message, data, args } = context;
  if (!data) return;
  // The dispatcher verifies the author using both phone and LID aliases.
  const choice = args.trim(), targetNum = data.targetNum;
  const prompt = async (title, rows, step) => {
   const sent = await message.reply(panel(title, rows, "Josh System · Reply to this prompt"));
   global.client.replies.set(sent.key.id, { ...data, step });
  };
  if (data.step === "main_menu") {
   if (choice === "1") return prompt("Link account", ["Enter the full phone number, including country code.", "Reply with !260XXXXXXXXX."], "link_account");
   if (choice === "2") return message.reply(panel("Input protocol", ["PREFIX   !", "SCOPE    Every linked account", "EXAMPLE  !start · !stats · !help"]));
   if (choice === "3") return prompt("Delegate administrator", ["New role: ADMIN · Below Owner", "Reply with !260XXXXXXXXX.", "Use !role <number> <role> for other access levels."], "add_admin");
   if (choice === "4") return message.reply(panel("Session status", [
    `ACCOUNT  ${targetNum}`,
    `SESSION  ${global.client.activeSockets.has(targetNum) ? "CONNECTED" : "DISCONNECTED"}`,
    `COMMANDS ${global.client.pausedAccounts.has(targetNum) ? "PAUSED" : "ACTIVE"}`,
    "PREFIX   !", "ROLES    !role list · !admin list"
   ]));
   if (choice === "5") {
    const paused = global.client.pausedAccounts.has(targetNum);
    paused ? global.client.pausedAccounts.delete(targetNum) : global.client.pausedAccounts.add(targetNum);
    return message.reply(panel("Session state", [`ACCOUNT  ${targetNum}`, `COMMANDS ${paused ? "RESUMED" : "PAUSED"}`]));
   }
   if (choice === "6") return prompt("Sign out", [`ACCOUNT  ${targetNum}`, "The account will need to be linked again.", "Reply !YES to sign out or !NO to cancel."], "confirm_logout");
  } else if (data.step === "link_account") {
   await message.reply(panel("Link account", [`ACCOUNT  ${choice}`, "STATE    Requesting pairing code"]));
   try {
    const code = await global.client.pairAccount(choice);
    await message.reply(panel("Pairing code", [`CODE     ${code}`, "WhatsApp → Linked devices → Link with phone number instead.", "Keep this code private."]));
   } catch {
    await message.reply(panel("Link account", ["STATE    Pairing failed", "Check the private server logs, then retry !manager."]));
   }
  } else if (data.step === "add_admin") {
   return setRole(context, choice, "admin");
  } else if (data.step === "confirm_logout") {
   if (choice.toUpperCase() === "YES") {
    await message.reply(panel("Sign out", [`ACCOUNT  ${targetNum}`, "STATE    Signing out"]));
    await sock.logout();
   } else {
    await message.reply(panel("Sign out", ["STATE    Cancelled"]));
   }
  }
 }
};
