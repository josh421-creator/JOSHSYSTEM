import dotenv from "dotenv";
import P from "pino";
import qrcode from "qrcode-terminal";
import makeWASocket, { useMultiFileAuthState, fetchLatestBaileysVersion, Browsers, DisconnectReason, makeCacheableSignalKeyStore, delay } from "baileys";
import * as pkg from "baileys";
import utils from "./utils/utils.js";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import log from "./utils/log.js";
import fs from "fs-extra";
import express from "express";
import messageHandler from "./handler/messagehandler.js";
import db from "./utils/data.js";
import NodeCache from "node-cache";
import { loadRuntimeConfig, saveRuntimeConfig } from "./utils/config-store.js";
import { normalizeId } from "./utils/access.js";
import { loadPolicy } from "./utils/policy.js";
import { startupPanel } from "./utils/menu.js";
dotenv.config();
const logger = P({ level: "silent" });
const MAIN_SESSION_DIR = path.join(process.cwd(), "cache", "auth_info_baileys");
const EXTRA_SESSIONS_DIR = path.join(process.cwd(), "cache", "sessions");
const SETTINGS_PATH = path.join(process.cwd(), "cache", "accountSettings.json");
const sessions = new Map(), pairing = new Set(), reconnectTimers = new Set();
let config, server, stopping = false;

const MAX_MESSAGE_CACHE_KEYS = 500;
const MAX_RETRY_CACHE_KEYS = 200;
function createBoundedCache(limit) {
 const cache = new NodeCache({ stdTTL: 300, checkperiod: 60, useClones: false });
 const insertionOrder = new Map();
 const set = cache.set.bind(cache);
 cache.on("del", key => insertionOrder.delete(key));
 cache.set = (key, value, ttl) => {
  insertionOrder.delete(key);
  while (insertionOrder.size >= limit) {
   const oldest = insertionOrder.keys().next().value;
   if (oldest === undefined) break;
   insertionOrder.delete(oldest);
   cache.del(oldest);
  }
  insertionOrder.set(key, true);
  return ttl === undefined ? set(key, value) : set(key, value, ttl);
 };
 return cache;
}

async function startSession(sessionPath, isMain = false, number = "Main", retries = 0) {
 const cache = createBoundedCache(MAX_MESSAGE_CACHE_KEYS);
 await fs.ensureDir(sessionPath);
 const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
 const { version } = await fetchLatestBaileysVersion();
 const retryCache = createBoundedCache(MAX_RETRY_CACHE_KEYS);
 const sock = makeWASocket({
  logger, version, auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
  printQRInTerminal: false, browser: Browsers.ubuntu("Chrome"), msgRetryCounterCache: retryCache,
  markOnlineOnConnect: true, getMessage: async key => cache.get(`${key.remoteJid}:${key.id}`)
 });
 let resolveReady, requested = false, accountNumber;
 const ready = new Promise(resolve => { resolveReady = resolve; });
 const record = { sock, ready, registered: state.creds.registered, number };
 sessions.set(sessionPath, record);
 sock.ev.on("creds.update", () => saveCreds().catch(error => log.error(`Cannot save session: ${error.message}`)));
 sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
  try {
   if (qr) {
    resolveReady();
    if (isMain && !state.creds.registered) {
     if (process.env.PAIRING_NUMBER && !requested) {
      requested = true;
      await delay(1000);
      const code = await sock.requestPairingCode(process.env.PAIRING_NUMBER);
      console.log(`[JOSH SYSTEM] WhatsApp pairing code: ${code}`);
      log.info("WhatsApp > Linked devices > Link a device > Link with phone number instead.");
     } else if (!process.env.PAIRING_NUMBER) {
      qrcode.generate(qr, { small: true });
      log.info("Scan this QR from WhatsApp > Linked devices > Link a device.");
     }
    }
   }
   if (connection === "open") {
    accountNumber = normalizeId(sock.user.id);
    global.client.activeSockets.set(accountNumber, sock);
    record.registered = true;
    retries = 0;
    resolveReady();
    if (isMain) global.client.mainNumber = accountNumber;
    log.success("Josh System connected to WhatsApp.");
   } else if (connection === "close") {
    if (accountNumber && global.client.activeSockets.get(accountNumber) === sock) global.client.activeSockets.delete(accountNumber);
    if (sessions.get(sessionPath) === record) sessions.delete(sessionPath);
    cache.close(); retryCache.close();
    if (stopping) return;
    const reason = lastDisconnect?.error?.output?.statusCode;
    if (reason === DisconnectReason.loggedOut) {
     log.warn("WhatsApp session logged out. Stop the bot and reset that session folder to link again.");
     return;
    }
    const ms = reason === DisconnectReason.restartRequired ? 1000 : Math.min(30000, 1000 * 2 ** Math.min(retries + 1, 5));
    const timer = setTimeout(() => {
     reconnectTimers.delete(timer);
     if (!stopping) startSession(sessionPath, isMain, number, retries + 1).catch(fatal);
    }, ms);
    reconnectTimers.add(timer);
   }
  } catch (error) { log.error(`Session operation failed: ${error.message}`); }
 });
 sock.ev.on("messages.upsert", async ({ messages, type }) => {
  if (type !== "notify" || !sock.user) return;
  for (const event of messages) {
   if (!event.key.remoteJid || event.key.remoteJid === "status@broadcast") continue;
   cache.set(`${event.key.remoteJid}:${event.key.id}`, event.message);
   await messageHandler({ font: utils.font, event, sock, log, proto: pkg.proto });
  }
 });
 return record;
}

async function pairAccount(rawNumber) {
 const number = String(rawNumber || "");
 if (!/^\d{8,15}$/.test(number)) throw new Error("Use 8 to 15 digits with country code and no +.");
 if (pairing.has(number)) throw new Error("Pairing already in progress.");
 if (global.client.activeSockets.has(number)) throw new Error("Account is already connected.");
 pairing.add(number);
 const sessionPath = path.join(EXTRA_SESSIONS_DIR, `auth_${number}`);
 let timeout;
 try {
  const record = sessions.get(sessionPath) || await startSession(sessionPath, false, number);
  if (record.registered) throw new Error("Saved session exists. Wait for it to reconnect.");
  await Promise.race([record.ready, new Promise((_, reject) => {
   timeout = setTimeout(() => reject(new Error("WhatsApp pairing timed out.")), 30000);
  })]);
  const code = await record.sock.requestPairingCode(number);
  return code;
 } finally { clearTimeout(timeout); pairing.delete(number); }
}

async function startServer() {
 const app = express();
 app.disable("x-powered-by");
 app.use(express.json({ limit: "10kb" }));
 app.get("/", (_, res) => res.json({ name: "Josh System", status: "running", connected: global.client.activeSockets.size }));
 app.post("/pair", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const expected = process.env.API_TOKEN;
  if (!expected) return res.status(503).json({ error: "HTTP pairing is disabled." });
  const token = req.get("Authorization")?.replace(/^Bearer /, "") || "";
  const a = Buffer.from(token), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: "Unauthorized" });
  try { res.json({ code: await pairAccount(req.body.number) }); }
  catch (error) { res.status(400).json({ error: error.message }); }
 });
 app.post("/webhook/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const expected = process.env.API_TOKEN;
  if (!expected) return res.status(503).json({ error: "Webhooks are disabled (set API_TOKEN)." });
  const token = req.get("Authorization")?.replace(/^Bearer /, "") || "";
  const a = Buffer.from(token), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: "Unauthorized" });
  const sock = global.client.activeSockets.get(global.client.mainNumber) || [...global.client.activeSockets.values()][0];
  if (!sock) return res.status(503).json({ error: "WhatsApp socket not connected yet." });
  const rawTo = String(req.body?.to || config.OWNER_NUMBER || global.client.mainNumber || "").trim();
  const text = String(req.body?.text || req.body?.message || "").trim();
  if (!rawTo || !text) return res.status(400).json({ error: "Provide 'to' (or OWNER_NUMBER) and 'text'." });
  const jid = rawTo.includes("@") ? rawTo : `${normalizeId(rawTo)}@s.whatsapp.net`;
  try {
   await sock.sendMessage(jid, { text: `🔗 *[${req.params.id}]*\n${text.slice(0, 3500)}` });
   res.json({ ok: true, id: req.params.id, to: jid });
  } catch (error) { res.status(500).json({ error: error.message }); }
 });
 server = app.listen(config.PORT, process.env.HOST || "127.0.0.1", () => log.info(`Josh System health endpoint on port ${config.PORT}.`));
 server.on("error", fatal);
}
function fatal(error) { log.error(`Josh System initialization failed: ${error.message}`); process.exit(1); }
async function init() {
 const defaults = await fs.readJson(new URL("./config.json", import.meta.url));
 config = { ...defaults, ...loadRuntimeConfig(), PREFIX: "!", botname: "Josh System", OWNER_NUMBER: process.env.OWNER_NUMBER || "" };
 config.PORT = Number(process.env.PORT || defaults.PORT || 7030);
 config.keys = { pastebin: process.env.PASTEBIN_API_KEY || "", IMGBB: process.env.IMGBB_API_KEY || "" };
 if (process.env.PAIRING_NUMBER && !/^\d{8,15}$/.test(process.env.PAIRING_NUMBER)) throw new Error("PAIRING_NUMBER must contain digits only, including country code.");
 if (config.OWNER_NUMBER && !/^\d{8,15}$/.test(config.OWNER_NUMBER)) throw new Error("OWNER_NUMBER must contain digits only, including country code.");
 global.client = { config, startTime: Date.now(), commands: new Map(), aliases: new Map(), events: new Map(),
  cooldowns: new Map(), reactions: new Map(), replies: new Map(), pausedAccounts: new Set(),
  accountSettings: {}, mainNumber: null, activeSockets: new Map(), pairAccount };
 global.client.policy = loadPolicy();
 global.utils = utils;
 await fs.ensureDir(MAIN_SESSION_DIR);
 await fs.ensureDir(EXTRA_SESSIONS_DIR);
 saveRuntimeConfig(config);
 if (await fs.pathExists(SETTINGS_PATH)) global.client.accountSettings = await fs.readJson(SETTINGS_PATH);
 await db.initSQLite();
 await utils.loadAll();
 const metadata = await fs.readJson(new URL("./package.json", import.meta.url));
 console.log(startupPanel({ version: metadata.version, modules: global.client.commands.size }));
 await startServer();
 await startSession(MAIN_SESSION_DIR, true);
 for (const folder of await fs.readdir(EXTRA_SESSIONS_DIR)) {
  if (/^auth_\d{8,15}$/.test(folder)) await startSession(path.join(EXTRA_SESSIONS_DIR, folder), false, folder.slice(5));
 }
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => {
 stopping = true;
 for (const timer of reconnectTimers) clearTimeout(timer);
 server?.close();
 for (const { sock } of sessions.values()) sock.end(undefined);
 await db.close?.();
 process.exit(0);
});
process.on("uncaughtException", fatal);
process.on("unhandledRejection", fatal);
init().catch(fatal);
