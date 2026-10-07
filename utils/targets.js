import { canonicalJid } from "./policy.js";
import { expandIdentity, normalizeId } from "./access.js";
export async function resolveTarget(context, raw) {
 const info = context.event.message?.extendedTextMessage?.contextInfo || {};
 let jid;
 if (raw) {
  const value = String(raw).replace(/^@/, "");
  const mentioned = info.mentionedJid?.find(id => normalizeId(id) === normalizeId(value));
  if (String(raw).startsWith("@") && mentioned) jid = mentioned;
  else if (/^\+?\d{8,15}$/.test(value)) {
   const phone = value.replace(/^\+/, "");
   if (context.sock.onWhatsApp) {
    const result = await context.sock.onWhatsApp(phone);
    if (!result?.[0]?.exists) throw new Error("That number is not registered on WhatsApp.");
    jid = result[0].jid || phone + "@s.whatsapp.net";
   } else jid = phone + "@s.whatsapp.net";
  } else if (/^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(value)) jid = value;
  else throw new Error("Use a phone number with country code, an @number, a mention or a reply.");
 } else jid = info.mentionedJid?.[0] || info.participant;
 if (!jid) throw new Error("Supply a number with country code, mention someone or reply to them.");
 const aliases = await expandIdentity(context.sock, [jid]);
 const phone = aliases.find(id => id.endsWith("@s.whatsapp.net"));
 return { jid: canonicalJid(jid), aliases, label: phone ? "+" + normalizeId(phone) : "@" + normalizeId(jid) };
}
export function targetContext(context, target) {
 return { ...context, senderID: target.jid, identityJids: target.aliases,
  event: { key: { fromMe: false } }, admins: global.client.config.admins || [] };
}
export async function injectTarget(context, argumentIndex) {
 const raw = context.args[argumentIndex];
 if (!raw || !/^[@+]?\d{8,15}(?:@(s\.whatsapp\.net|lid))?$/.test(raw)) return context;
 const target = await resolveTarget(context, raw);
 const original = context.event.message;
 const info = original.extendedTextMessage?.contextInfo || {};
 const text = original.extendedTextMessage?.text || original.conversation || "";
 return { ...context, target, event: { ...context.event, message: { ...original,
  extendedTextMessage: { ...(original.extendedTextMessage || {}), text,
   contextInfo: { ...info, participant: target.jid, mentionedJid: [target.jid] } } } } };
}
