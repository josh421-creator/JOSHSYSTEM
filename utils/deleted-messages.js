import fs from "node:fs";
import path from "node:path";

const SETTINGS_FILE = path.join(process.cwd(), "cache", "groupSettings.json");
const ACTIVE_TTL = 15 * 60 * 1000;
const DELETED_TTL = 24 * 60 * 60 * 1000;
const MAX_ACTIVE = 500;
const MAX_ACTIVE_PER_CHAT = 100;
const MAX_DELETED = 100;
const MAX_DELETED_PER_CHAT = 10;
const MAX_MEDIA_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_MEDIA_BYTES = 16 * 1024 * 1024;
const MAX_MEDIA_QUEUE = 6;

let settings = {};
try {
    settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")) || {};
} catch {}
if (!settings || typeof settings !== "object" || Array.isArray(settings)) settings = {};

const active = new Map();
const activeByChat = new Map();
const deleted = new Map();
const deletedByChat = new Map();
const retained = new Set();
const buffered = new Set();
let mediaBytes = 0;
const mediaQueue = [];
let draining = false;

const messageKey = (account, chat, id) => account + "|" + chat + "|" + id;
const chatKey = (account, chat) => account + "|" + chat;

function persistSettings() {
    let current = {};
    try {
        const loaded = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
        if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) current = loaded;
    } catch {}
    for (const [chat, value] of Object.entries(settings)) {
        current[chat] = { ...(current[chat] || {}), antiDelete: value.antiDelete };
    }
    settings = current;
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
    const tmp = SETTINGS_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, SETTINGS_FILE);
}

function releaseBuffer(entry) {
    if (!entry?.buffer) return;
    mediaBytes = Math.max(0, mediaBytes - entry.buffer.length);
    buffered.delete(entry);
    entry.buffer = null;
    if (entry.mediaType) entry.mediaNote ||= "memory cap";
}

function forgetEntry(key, entry) {
    if (active.get(key) === entry) {
        active.delete(key);
        removeActiveKey(key, chatKey(entry.account, entry.chat));
    }
    if (deleted.get(key) === entry) {
        deleted.delete(key);
        removeDeletedKey(key, chatKey(entry.account, entry.chat));
    }
    retained.delete(entry);
    releaseBuffer(entry);
}

function prune(now = Date.now()) {
    for (const [key, entry] of active) {
        if (now - entry.receivedAt <= ACTIVE_TTL) break;
        forgetEntry(key, entry);
    }
    for (const [key, entry] of deleted) {
        if (now - entry.deletedAt <= DELETED_TTL) break;
        forgetEntry(key, entry);
    }
}

function unwrap(message) {
    let current = message;
    for (let i = 0; i < 5 && current; i++) {
        const inner = current.ephemeralMessage?.message ||
            current.viewOnceMessage?.message ||
            current.viewOnceMessageV2?.message ||
            current.viewOnceMessageV2Extension?.message ||
            current.documentWithCaptionMessage?.message ||
            current.editedMessage?.message;
        if (!inner) break;
        current = inner;
    }
    return current;
}

function findMedia(message) {
    const m = unwrap(message);
    if (!m) return null;
    const types = [
        ["imageMessage", "image"],
        ["videoMessage", "video"],
        ["audioMessage", "audio"],
        ["stickerMessage", "sticker"],
        ["documentMessage", "document"]
    ];
    for (const [field, type] of types) {
        if (!m[field]) continue;
        const node = m[field];
        return {
            type,
            node,
            mimetype: String(node.mimetype || "").split(";")[0],
            fileName: String(node.fileName || node.title || "recovered_file").slice(0, 120),
            caption: String(node.caption || "").slice(0, 1000),
            ptt: Boolean(node.ptt),
            declaredSize: Number(node.fileLength || 0)
        };
    }
    return null;
}

export function antiDeleteEnabled(account, chat) {
    return chat.endsWith("@g.us") && settings[chat]?.antiDelete?.[account] === true;
}

export function setAntiDelete(account, chat, enabled) {
    if (!chat.endsWith("@g.us")) throw new Error("Deleted-message recovery is available only in groups.");
    settings[chat] ||= {};
    if (!settings[chat].antiDelete || typeof settings[chat].antiDelete !== "object" || Array.isArray(settings[chat].antiDelete)) {
        settings[chat].antiDelete = {};
    }
    settings[chat].antiDelete[account] = Boolean(enabled);
    persistSettings();
    if (!enabled) clearChat(chat, account);
}

function removeActiveKey(key, accountChat) {
    const list = activeByChat.get(accountChat);
    if (!list) return;
    const index = list.indexOf(key);
    if (index >= 0) list.splice(index, 1);
    if (!list.length) activeByChat.delete(accountChat);
}

export function captureIncoming({ account, chat, event, sender, name, sock }) {
    if (!antiDeleteEnabled(account, chat) || event.key?.fromMe || !event.key?.id) return;
    prune();
    const key = messageKey(account, chat, event.key.id);
    const media = findMedia(event.message);
    const entry = {
        id: event.key.id,
        account,
        chat,
        sender: String(sender || ""),
        name: String(name || "").slice(0, 80),
        text: String(event.message?.conversation ||
            event.message?.extendedTextMessage?.text ||
            media?.caption || "").slice(0, 1500),
        mediaType: media?.type || "",
        mimetype: media?.mimetype || "",
        fileName: media?.fileName || "",
        ptt: media?.ptt || false,
        buffer: null,
        receivedAt: Date.now(),
        deletedAt: 0,
        mediaReady: Promise.resolve()
    };

    const previous = active.get(key) || deleted.get(key);
    if (previous) forgetEntry(key, previous);
    const accountChat = chatKey(account, chat);
    active.set(key, entry);
    retained.add(entry);
    const list = activeByChat.get(accountChat) || [];
    list.push(key);
    activeByChat.set(accountChat, list);
    while (list.length > MAX_ACTIVE_PER_CHAT) {
        const oldest = list.shift();
        const old = active.get(oldest);
        if (old) forgetEntry(oldest, old);
    }
    while (active.size > MAX_ACTIVE) {
        const oldest = active.keys().next().value;
        const old = active.get(oldest);
        if (!old) break;
        forgetEntry(oldest, old);
    }

    if (!media) return;
    if (media.declaredSize > MAX_MEDIA_BYTES) {
        entry.mediaNote = "too large";
        return;
    }
    if (mediaQueue.length >= MAX_MEDIA_QUEUE) {
        entry.mediaNote = "busy";
        return;
    }

    let resolveMedia;
    entry.mediaReady = new Promise(resolve => { resolveMedia = resolve; });
    mediaQueue.push({
        key,
        entry,
        event: { key: event.key, message: event.message },
        sock,
        resolve: resolveMedia
    });
    drainMediaQueue();
}

async function drainMediaQueue() {
    if (draining) return;
    draining = true;
    try {
        while (mediaQueue.length) {
            const task = mediaQueue.shift();
            try {
                if (!retained.has(task.entry) || !antiDeleteEnabled(task.entry.account, task.entry.chat)) continue;
                let downloadMediaMessage;
                try {
                    downloadMediaMessage = (await import("baileys")).downloadMediaMessage;
                } catch {
                    downloadMediaMessage = (await import("@whiskeysockets/baileys")).downloadMediaMessage;
                }
                const silent = {
                    level: "silent", info() {}, warn() {}, error() {}, debug() {}, trace() {},
                    child() { return silent; }
                };
                const data = await downloadMediaMessage(task.event, "buffer", {}, {
                    logger: silent,
                    reuploadRequest: task.sock?.updateMediaMessage
                });
                if (!data?.length) {
                    task.entry.mediaNote = "unavailable";
                } else if (data.length > MAX_MEDIA_BYTES) {
                    task.entry.mediaNote = "too large";
                } else if (retained.has(task.entry) && antiDeleteEnabled(task.entry.account, task.entry.chat)) {
                    task.entry.buffer = Buffer.from(data);
                    buffered.add(task.entry);
                    mediaBytes += task.entry.buffer.length;
                    while (mediaBytes > MAX_TOTAL_MEDIA_BYTES && buffered.size) {
                        releaseBuffer(buffered.values().next().value);
                    }
                }
            } catch {
                task.entry.mediaNote = "unavailable";
            } finally {
                task.resolve();
            }
        }
    } finally {
        draining = false;
    }
}

export async function waitForMedia(entry, timeoutMs = 1500) {
    if (!entry?.mediaType || entry.buffer || entry.mediaNote || !entry.mediaReady) return;
    await Promise.race([
        entry.mediaReady,
        new Promise(resolve => setTimeout(resolve, timeoutMs))
    ]);
}

function removeDeletedKey(key, accountChat) {
    const list = deletedByChat.get(accountChat);
    if (!list) return;
    const index = list.indexOf(key);
    if (index >= 0) list.splice(index, 1);
    if (!list.length) deletedByChat.delete(accountChat);
}

export function archiveDeleted(account, chat, id, entry) {
    if (!entry || !antiDeleteEnabled(account, chat)) return false;
    const key = messageKey(account, chat, id);
    if (active.get(key) === entry) {
        active.delete(key);
        removeActiveKey(key, chatKey(account, chat));
    }
    const existing = deleted.get(key);
    if (existing) forgetEntry(key, existing);
    entry.deletedAt = Date.now();
    deleted.set(key, entry);
    retained.add(entry);

    const accountChat = chatKey(account, chat);
    const list = deletedByChat.get(accountChat) || [];
    list.push(key);
    deletedByChat.set(accountChat, list);
    while (list.length > MAX_DELETED_PER_CHAT) {
        const oldest = list.shift();
        const old = deleted.get(oldest);
        if (old) forgetEntry(oldest, old);
    }
    while (deleted.size > MAX_DELETED) {
        const oldest = deleted.keys().next().value;
        const old = deleted.get(oldest);
        if (!old) break;
        removeDeletedKey(oldest, chatKey(old.account, old.chat));
        forgetEntry(oldest, old);
    }
    return true;
}

export function findIncoming(account, chat, id) {
    prune();
    return active.get(messageKey(account, chat, id)) || null;
}

export function listDeleted(account, chat, limit = 10) {
    prune();
    const entries = [];
    for (const entry of deleted.values()) {
        if (entry.account === account && entry.chat === chat) entries.push(entry);
    }
    return entries.slice(-Math.min(10, Math.max(0, limit))).reverse();
}

export function clearChat(chat, account) {
    for (let i = mediaQueue.length - 1; i >= 0; i--) {
        if (mediaQueue[i].entry.chat === chat && (!account || mediaQueue[i].entry.account === account)) {
            const [task] = mediaQueue.splice(i, 1);
            task.resolve();
        }
    }
    for (const [key, entry] of active) {
        if (entry.chat === chat && (!account || entry.account === account)) forgetEntry(key, entry);
    }
    for (const [key, entry] of deleted) {
        if (entry.chat === chat && (!account || entry.account === account)) forgetEntry(key, entry);
    }
    for (const key of [...activeByChat.keys()]) {
        if (account ? key === chatKey(account, chat) : key.endsWith("|" + chat)) activeByChat.delete(key);
    }
    for (const key of [...deletedByChat.keys()]) {
        if (account ? key === chatKey(account, chat) : key.endsWith("|" + chat)) deletedByChat.delete(key);
    }
}

export async function sendRecoveredMessage(sock, chat, entry) {
    const who = entry.name || entry.sender || "unknown sender";
    const head = "🗑️ Deleted message recovered from " + who;
    const text = String(entry.text || "").slice(0, 1200);
    const hasBuffer = Boolean(entry.buffer?.length);
    const canCaption = hasBuffer && ["image", "video", "document"].includes(entry.mediaType);
    const caption = (head + (text ? "\n" + text : "")).slice(0, 950);
    if (text && !canCaption) await sock.sendMessage(chat, { text: head + "\n" + text });

    if (hasBuffer) {
        const bytes = Buffer.from(entry.buffer);
        switch (entry.mediaType) {
            case "image":
                await sock.sendMessage(chat, { image: bytes, caption });
                break;
            case "video":
                await sock.sendMessage(chat, { video: bytes, caption });
                break;
            case "audio":
                await sock.sendMessage(chat, { audio: bytes, mimetype: entry.mimetype || "audio/mp4", ptt: entry.ptt });
                break;
            case "sticker":
                await sock.sendMessage(chat, { sticker: bytes });
                break;
            case "document":
                await sock.sendMessage(chat, { document: bytes, mimetype: entry.mimetype || "application/octet-stream", fileName: entry.fileName || "recovered_file", caption });
                break;
        }
    } else if (entry.mediaType) {
        const why = entry.mediaNote === "too large" ? "over the 2 MB media limit" :
            entry.mediaNote === "busy" ? "the media cache was busy" :
            entry.mediaNote === "memory cap" ? "the memory limit was reached" :
            "media could not be cached";
        await sock.sendMessage(chat, { text: head + "\n[Media not retained: " + why + ".]" });
    }
}
