import fs from "node:fs";
import path from "node:path";
export const levels = Object.freeze({ user: 0, trusted: 1, moderator: 2, admin: 3, owner: 4 });
export const freshPolicy = () => ({ version: 1, enabledChats: [], users: {}, banned: [], commandLevels: {} });
export function policy() { return global.client.policy ||= freshPolicy(); }
export function loadPolicy() {
 const file = process.env.JOSH_POLICY_PATH || path.join(process.cwd(), "cache", "accessPolicy.json");
 return fs.existsSync(file) ? { ...freshPolicy(), ...JSON.parse(fs.readFileSync(file, "utf8")) } : freshPolicy();
}
export function savePolicy() {
 const file = process.env.JOSH_POLICY_PATH || path.join(process.cwd(), "cache", "accessPolicy.json");
 fs.mkdirSync(path.dirname(file), { recursive: true });
 fs.writeFileSync(file + ".tmp", JSON.stringify(policy(), null, 2), { mode: 0o600 });
 fs.renameSync(file + ".tmp", file);
}
export function canonicalJid(raw) {
 const [id, domain] = String(raw || "").split("@");
 return id.replace(/^[@+]/, "").split(":")[0] + "@" + (domain || "s.whatsapp.net");
}
export function chatKey(context) {
 const jid = context.threadID.endsWith("@g.us") ? context.threadID : canonicalJid(context.chatJid || context.event.key.remoteJidAlt || context.threadID);
 return canonicalJid(context.sock.user.id) + "|" + jid;
}
export function chatEnabled(context) { return policy().enabledChats.includes(chatKey(context)); }
export function setChatEnabled(context, enabled) {
 const key = chatKey(context), keys = new Set(policy().enabledChats);
 enabled ? keys.add(key) : keys.delete(key);
 policy().enabledChats = [...keys]; savePolicy();
}
export function banned(context) { return context.identityJids?.some(id => policy().banned.includes(id)) || false; }
