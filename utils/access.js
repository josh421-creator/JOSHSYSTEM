import { canonicalJid, levels, policy } from "./policy.js";
export const normalizeId = id => String(id || "").split("@")[0].split(":")[0].replace(/^\+/, "");
export function senderIds({ sock, event, senderID, identityJids = [] }) {
 const ids = [senderID, ...identityJids];
 if (event.key.fromMe) ids.push(sock.user?.id, sock.user?.lid);
 else if (event.key.participant) ids.push(event.key.participantAlt);
 else ids.push(event.key.remoteJidAlt);
 return new Set(ids.filter(Boolean).map(normalizeId));
}
export function isOwner(context) {
 const ids = senderIds(context), client = global.client;
 if (client.config.OWNER_NUMBER) return ids.has(normalizeId(client.config.OWNER_NUMBER));
 const main = client.activeSockets.get(client.mainNumber);
 return [client.mainNumber, main?.user?.lid].filter(Boolean).some(id => ids.has(normalizeId(id)));
}
export function identityJids(context) {
 const { sock, event, senderID } = context;
 return [...new Set([senderID, ...(context.identityJids || []),
  ...(event.key.fromMe ? [sock.user?.id, sock.user?.lid] : [event.key.participant ? event.key.participantAlt : event.key.remoteJidAlt])
 ].filter(Boolean).map(canonicalJid))];
}
export async function expandIdentity(sock, jids) {
 const expanded = new Set(jids.filter(Boolean).map(canonicalJid));
 const mapping = sock.signalRepository?.lidMapping;
 for (const jid of [...expanded]) {
  let alt;
  if (jid.endsWith("@lid") && mapping?.getPNForLID) alt = await mapping.getPNForLID(jid);
  else if (jid.endsWith("@s.whatsapp.net") && mapping?.getLIDForPN) alt = await mapping.getLIDForPN(jid);
  if (alt) expanded.add(canonicalJid(alt));
 }
 return [...expanded];
}
export function rank(context) {
 if (isOwner(context)) return levels.owner;
 const declared = identityJids(context).filter(id => Object.hasOwn(policy().users, id)).map(id => policy().users[id]);
 if (declared.length) return Math.max(...declared.map(name => levels[name] ?? 0));
 if (context.event.key.fromMe) return levels.admin;
 const ids = senderIds(context);
 return (context.admins || []).some(id => ids.has(normalizeId(id))) ? levels.admin : levels.user;
}
export const roleName = context => Object.keys(levels).find(name => levels[name] === rank(context)) || "user";
export const isAccountAdmin = context => rank(context) >= levels.moderator;
export async function groupAdmin(context) {
 if (!context.threadID.endsWith("@g.us")) return false;
 const metadata = context.groupMetadata ||= await context.sock.groupMetadata(context.threadID), ids = senderIds(context);
 return metadata.participants.some(p => Boolean(p.admin) &&
  [p.id, p.phoneNumber, p.lid].filter(Boolean).some(id => ids.has(normalizeId(id))));
}
export function minimumLevel(command) {
 const base = command.config.access ? levels[command.config.access] :
  ({ 0: 0, 1: 2, 2: 0, 3: 4 }[Number(command.config.role || 0)] ?? 4);
 const override = levels[policy().commandLevels[command.config.name]] ?? 0;
 return Math.max(base ?? 4, override);
}
export async function authorize(command, context) {
 if (rank(context) < minimumLevel(command)) return false;
 if (command.config.chatControl) return rank(context) >= levels.admin || await groupAdmin(context);
 if (Number(command.config.role) === 2) return context.threadID.endsWith("@g.us") &&
  (rank(context) >= levels.moderator || await groupAdmin(context));
 return true;
}
