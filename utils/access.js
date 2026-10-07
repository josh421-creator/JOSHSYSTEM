export const normalizeId = id => String(id || "").split("@")[0].split(":")[0].replace(/^\+/, "");
export function senderIds({ sock, event, senderID }) {
 const ids = [senderID];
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
export function isAccountAdmin(context) {
 if (isOwner(context) || context.event.key.fromMe) return true;
 const ids = senderIds(context);
 return (context.admins || []).some(id => ids.has(normalizeId(id)));
}
export async function authorize(command, context) {
 const role = Number(command.config?.role || 0);
 if (role === 0) return true;
 if (role === 3) return isOwner(context);
 if (role === 1) return isAccountAdmin(context);
 if (role !== 2 || !context.threadID.endsWith("@g.us")) return false;
 const metadata = await context.sock.groupMetadata(context.threadID), ids = senderIds(context);
 return metadata.participants.some(p => Boolean(p.admin) &&
  [p.id, p.phoneNumber, p.lid].filter(Boolean).some(id => ids.has(normalizeId(id))));
}
