import { panel, clean, numbered } from "../../utils/menu.js";
import { normalizeId } from "../../utils/access.js";

export default {
 config: {
  name: "groupinfo", aliases: ["groupdetails", "ginfo", "boxinfo", "gcinfo"],
  maintainer: "Josh", description: "Inspect group membership and administration",
  usage: "!groupinfo", role: 0, category: "group", cooldown: 5
 },
 async onRun({ sock, message, threadID, event }) {
  if (!threadID.endsWith("@g.us")) return message.reply(panel("Group / Inspection", ["This command requires a group chat."]));
  try {
   const { subject, desc, participants, creation, owner, id } = await sock.groupMetadata(threadID);
   const admins = participants.filter(p => Boolean(p.admin));
   const created = creation ? new Date(creation * 1000).toISOString().slice(0, 10) : "Unavailable";
   const report = panel("Group / Inspection", [
    `NAME     ${clean(subject)}`, `ID       ${id}`,
    `OWNER    ${owner ? "@" + normalizeId(owner) : "Unavailable"}`, `CREATED  ${created} · UTC`, "",
    "*Membership*", `TOTAL    ${participants.length}`, `ADMINS   ${admins.length}`,
    `MEMBERS  ${participants.length - admins.length}`, "",
    ...(desc?.trim() ? ["*Description*", desc.slice(0, 200), ""] : []),
    "*Administrators*",
    ...(admins.length ? numbered(admins.map(p => `@${normalizeId(p.phoneNumber || p.id)} · ${p.admin === "superadmin" ? "OWNER" : "ADMIN"}`)) : ["None listed"])
   ], "Josh System · Group console");
   const mentions = [owner, ...admins.map(p => p.id)].filter(Boolean);
   const image = await sock.profilePictureUrl(threadID, "image").catch(() => null);
   await sock.sendMessage(threadID, image ? { image: { url: image }, caption: report, mentions } : { text: report, mentions }, { quoted: event });
  } catch (error) {
   await message.reply(panel("Group / Inspection", ["STATE    Failed", clean(error.message)]));
  }
 }
};
