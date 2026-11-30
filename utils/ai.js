// Josh System - shared AI toolkit (Groq). Used by chat, translate, scan, roast.
// Model names change often, so this file asks Groq which models your key can use
// and falls back through a preference list instead of trusting one fixed name.
import axios from "axios";
import fs from "fs-extra";
import path from "node:path";
import zlib from "node:zlib";
import dns from "node:dns/promises";
import net from "node:net";
import AdmZip from "adm-zip";
import FormData from "form-data";

const GROQ = "https://api.groq.com/openai/v1";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export const groqKey = () => process.env.GROQ_API_KEY || "";
export const cerebrasKey = () => process.env.CEREBRAS_API_KEY || "";
export const ollamaUrl = () => (process.env.OLLAMA_URL || "").replace(/\/+$/, "");
const list = (...items) => [...new Set(items.flat().filter(Boolean))];

// Order matters: the first one that works is used.
const PREF = {
    text: () => list(process.env.GROQ_MODEL, "openai/gpt-oss-120b", "qwen/qwen3.6-27b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"),
    vision: () => list(process.env.GROQ_VISION_MODEL, "qwen/qwen3.8-27b", "qwen/qwen3.6-27b"),
    build: () => list(process.env.GROQ_BUILD_MODEL, "openai/gpt-oss-120b", "qwen/qwen3.6-27b", "qwen/qwen3.8-27b")
};

/* ------------------------------------------------------------------ */
/*  Model discovery                                                     */
/* ------------------------------------------------------------------ */
let modelCache = { at: 0, ids: null };

export async function listModels(force = false) {
    if (!groqKey()) return null;
    if (!force && Date.now() - modelCache.at < 20 * 60 * 1000) return modelCache.ids;
    try {
        const { data } = await axios.get(`${GROQ}/models`, {
            headers: { Authorization: `Bearer ${groqKey()}` },
            timeout: 15000
        });
        modelCache = { at: Date.now(), ids: new Set((data?.data || []).map(m => m.id)) };
    } catch (error) {
        modelCache = { at: Date.now() - 19 * 60 * 1000, ids: modelCache.ids }; // try again in about a minute
    }
    return modelCache.ids;
}

async function candidates(kind) {
    const wanted = PREF[kind]();
    const available = await listModels();
    if (!available) return wanted;
    let ok = wanted.filter(id => available.has(id));
    if (!ok.length && kind !== "vision") {
        ok = [...available].filter(
            id => /(gpt-oss|qwen|llama|kimi)/i.test(id) && !/(guard|whisper|tts|safeguard|orpheus)/i.test(id)
        );
    }
    return ok;
}

/* ------------------------------------------------------------------ */
/*  Chat completion with fallbacks                                      */
/* ------------------------------------------------------------------ */
export const stripThinking = text =>
    String(text || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<think>[\s\S]*$/i, "").trim();

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const extrasFor = model => (/^openai\/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {});

// Only send fields the API accepts when passing an assistant turn back.
const tidy = m =>
    m.role === "assistant"
        ? { role: "assistant", content: m.content ?? "", ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) }
        : m;

async function completeOpenAICompat({ baseUrl, apiKey, model, messages, tools, maxTokens, temperature, timeout }) {
    const body = {
        model,
        messages: messages.map(tidy),
        temperature,
        max_tokens: maxTokens,
        ...(tools?.length ? { tools, tool_choice: "auto" } : {})
    };
    const headers = { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
    const { data } = await axios.post(`${baseUrl}/chat/completions`, body, { headers, timeout });
    const choice = data?.choices?.[0];
    const message = choice?.message;
    if (!message || (!message.content && !message.tool_calls?.length)) throw new Error(`${model}: empty reply`);
    return { message, model, finish: choice.finish_reason };
}

export async function complete({ messages, tools, kind = "text", maxTokens = 2048, temperature = 0.7, timeout = 60000 }) {
    const failures = [];

    if (groqKey()) {
        const models = await candidates(kind);
        for (const model of models) {
            let extras = extrasFor(model);
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    const body = {
                        model,
                        messages: messages.map(tidy),
                        temperature,
                        max_tokens: maxTokens,
                        ...extras,
                        ...(tools?.length ? { tools, tool_choice: "auto" } : {})
                    };
                    const { data } = await axios.post(`${GROQ}/chat/completions`, body, {
                        headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqKey()}` },
                        timeout
                    });
                    const choice = data?.choices?.[0];
                    const message = choice?.message;
                    if (!message || (!message.content && !message.tool_calls?.length)) {
                        failures.push(`${model}: empty reply`);
                        break;
                    }
                    return { message, model, finish: choice.finish_reason };
                } catch (error) {
                    const status = error.response?.status;
                    const detail = String(error.response?.data?.error?.message || error.message).slice(0, 160);
                    if (status === 401) { failures.push("Groq 401: invalid GROQ_API_KEY"); break; }

                    if (status === 429) {
                        const seconds = Number(error.response?.headers?.["retry-after"] || 0);
                        if (seconds > 0 && seconds <= 8 && attempt === 0) {
                            await wait(seconds * 1000);
                            continue;
                        }
                        failures.push(`${model}: rate limited`);
                        break;
                    }
                    if (status === 400 && Object.keys(extras).length && !/model|tool/i.test(detail)) {
                        extras = {};
                        continue;
                    }
                    failures.push(`${model}: ${status || ""} ${detail}`);
                    break;
                }
            }
        }
    } else {
        failures.push("GROQ_API_KEY not set");
    }

    // Fallback 1: Cerebras (ultra-fast OpenAI-compatible API)
    if (cerebrasKey() && kind !== "vision") {
        for (const model of list(process.env.CEREBRAS_MODEL, "llama-3.3-70b", "qwen-3-32b")) {
            try {
                return await completeOpenAICompat({
                    baseUrl: "https://api.cerebras.ai/v1", apiKey: cerebrasKey(), model,
                    messages, tools, maxTokens, temperature, timeout
                });
            } catch (e) { failures.push(`cerebras/${model}: ${e.message.slice(0, 120)}`); }
        }
    }

    // Fallback 2: Local Ollama / OpenAI-compatible endpoint
    if (ollamaUrl()) {
        const model = process.env.OLLAMA_MODEL || "llama3.2";
        try {
            return await completeOpenAICompat({
                baseUrl: ollamaUrl().endsWith("/v1") ? ollamaUrl() : `${ollamaUrl()}/v1`,
                apiKey: process.env.OLLAMA_API_KEY || "", model,
                messages, tools: kind === "vision" ? undefined : tools, maxTokens, temperature, timeout
            });
        } catch (e) { failures.push(`ollama/${model}: ${e.message.slice(0, 120)}`); }
    }

    throw new Error(failures.join(" | ") || "AI request failed — set GROQ_API_KEY, CEREBRAS_API_KEY, or OLLAMA_URL in .env");
}

// Simple helper: one question in, text out.
export async function askText({ system, user, kind = "text", maxTokens = 1500, temperature = 0.3 }) {
    const { message } = await complete({
        kind, maxTokens, temperature,
        messages: [
            ...(system ? [{ role: "system", content: system }] : []),
            { role: "user", content: user }
        ]
    });
    return stripThinking(message.content);
}

/* ------------------------------------------------------------------ */
/*  WhatsApp message helpers                                            */
/* ------------------------------------------------------------------ */
export function unwrap(message) {
    let current = message;
    for (let i = 0; i < 5 && current; i++) {
        const inner =
            current.ephemeralMessage?.message ||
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

export function contextOf(event) {
    const message = unwrap(event?.message);
    if (!message) return null;
    for (const value of Object.values(message)) {
        if (value && typeof value === "object" && value.contextInfo) return value.contextInfo;
    }
    return null;
}

export const textOf = message => {
    const m = unwrap(message);
    return (
        m?.conversation ||
        m?.extendedTextMessage?.text ||
        m?.imageMessage?.caption ||
        m?.videoMessage?.caption ||
        m?.documentMessage?.caption ||
        ""
    );
};

export const quotedTextOf = event => textOf(contextOf(event)?.quotedMessage);

const MEDIA_TYPES = [
    ["imageMessage", "image"],
    ["stickerMessage", "image"],
    ["documentMessage", "document"],
    ["audioMessage", "audio"],
    ["videoMessage", "video"]
];

function mediaIn(message, source) {
    const m = unwrap(message);
    if (!m) return null;
    for (const [type, kind] of MEDIA_TYPES) {
        if (m[type]) {
            const node = m[type];
            const mime = String(node.mimetype || "").split(";")[0];
            return {
                kind: kind === "document" && mime.startsWith("image/") ? "image" : kind,
                type, node, mime, source,
                name: node.fileName || node.title || "",
                size: Number(node.fileLength || 0),
                wrapper: { key: {}, message: { [type]: node } }
            };
        }
    }
    return null;
}

// Media sent in this message, or in the message being replied to.
export function findMedia(event) {
    return mediaIn(event?.message, "own") || mediaIn(contextOf(event)?.quotedMessage, "quoted");
}

let downloader;
async function getDownloader() {
    if (downloader) return downloader;
    try {
        downloader = (await import("baileys")).downloadMediaMessage;
    } catch (error) {
        downloader = (await import("@whiskeysockets/baileys")).downloadMediaMessage;
    }
    return downloader;
}

export async function downloadMedia(media, sock, maxBytes = 20 * 1024 * 1024) {
    if (media.size && media.size > maxBytes) {
        throw new Error(`That file is too big (${Math.round(media.size / 1048576)} MB). The limit is ${Math.round(maxBytes / 1048576)} MB.`);
    }
    const download = await getDownloader();
    const silent = { level: "silent", info() {}, warn() {}, error() {}, debug() {}, trace() {}, child() { return silent; } };
    const buffer = await download(media.wrapper, "buffer", {}, {
        logger: silent,
        reuploadRequest: sock?.updateMediaMessage
    });
    if (!buffer?.length) throw new Error("Could not download that file. Ask the sender to send it again.");
    if (buffer.length > maxBytes) throw new Error("That file is too big for me.");
    return buffer;
}

/* ------------------------------------------------------------------ */
/*  Images, voice notes and documents                                   */
/* ------------------------------------------------------------------ */
export async function toImageUrl(buffer, mimeHint = "") {
    let data = buffer;
    let mime = mimeHint.startsWith("image/")
        ? mimeHint
        : buffer[0] === 0x89
        ? "image/png"
        : buffer.toString("ascii", 8, 12) === "WEBP"
        ? "image/webp"
        : "image/jpeg";

    if (data.length > 1.2 * 1024 * 1024) {
        try {
            const sharp = (await import("sharp")).default;
            data = await sharp(data)
                .rotate()
                .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
                .jpeg({ quality: 80 })
                .toBuffer();
            mime = "image/jpeg";
        } catch (error) {
            if (data.length > 3 * 1024 * 1024) throw new Error("That image is too large and I could not shrink it.");
        }
    }
    return `data:${mime};base64,${data.toString("base64")}`;
}

export async function describeImage(dataUrl, question, maxTokens = 1200) {
    const { message } = await complete({
        kind: "vision", maxTokens, temperature: 0.3, timeout: 60000,
        messages: [{
            role: "user",
            content: [
                { type: "text", text: question },
                { type: "image_url", image_url: { url: dataUrl } }
            ]
        }]
    });
    return stripThinking(message.content);
}

export async function transcribe(buffer, mime = "audio/ogg") {
    const ext = /mpeg|mp3/.test(mime) ? "mp3" : /mp4|m4a|aac/.test(mime) ? "m4a" : /wav/.test(mime) ? "wav" : "ogg";
    const form = new FormData();
    form.append("file", buffer, { filename: `voice.${ext}`, contentType: mime });
    form.append("model", process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo");
    form.append("response_format", "json");
    const { data } = await axios.post(`${GROQ}/audio/transcriptions`, form, {
        headers: { ...form.getHeaders(), Authorization: `Bearer ${groqKey()}` },
        timeout: 60000,
        maxBodyLength: Infinity
    });
    return String(data?.text || "").trim();
}

const decodeXml = s =>
    s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");

function readDocx(buffer) {
    const zip = new AdmZip(buffer);
    const xml = zip.readAsText("word/document.xml");
    if (!xml) return "";
    return decodeXml(
        xml.replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    );
}

function readPptx(buffer) {
    const zip = new AdmZip(buffer);
    const slides = zip.getEntries()
        .filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.entryName))
        .sort((a, b) => Number(a.entryName.match(/\d+/)[0]) - Number(b.entryName.match(/\d+/)[0]));
    return slides.map((e, i) => {
        const text = [...e.getData().toString("utf8").matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
            .map(m => decodeXml(m[1])).join(" ");
        return `Slide ${i + 1}: ${text}`;
    }).join("\n");
}

function readXlsx(buffer) {
    const zip = new AdmZip(buffer);
    const sharedXml = zip.readAsText("xl/sharedStrings.xml") || "";
    const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m =>
        decodeXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join("")));
    const sheets = zip.getEntries()
        .filter(e => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.entryName))
        .sort((a, b) => Number(a.entryName.match(/\d+/)[0]) - Number(b.entryName.match(/\d+/)[0]));
    const out = [];
    sheets.forEach((entry, index) => {
        out.push(`Sheet ${index + 1}:`);
        const xml = entry.getData().toString("utf8");
        let rows = 0;
        for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
            if (++rows > 300) {
                out.push("...(more rows not shown)");
                break;
            }
            const cells = [...row[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
                const type = (c[1].match(/t="(\w+)"/) || [])[1];
                const value = ((c[2] || "").match(/<v>([\s\S]*?)<\/v>/) || [])[1];
                if (type === "s") return shared[Number(value)] ?? "";
                if (type === "inlineStr") return decodeXml(((c[2] || "").match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || "");
                return value ?? "";
            });
            out.push(cells.join("\t"));
        }
    });
    return out.join("\n");
}

// A small PDF reader for simple PDFs. Used only when pdf-parse is not installed.
function readPdfBasic(buffer) {
    const raw = buffer.toString("latin1");
    const out = [];
    const unescape = s =>
        s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c) =>
            ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" }[c] ?? String.fromCharCode(parseInt(c, 8))));
    for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
        let content;
        try {
            content = zlib.inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
        } catch (error) {
            content = m[1];
        }
        if (!/BT[\s\S]*?ET/.test(content)) continue;
        for (const bt of content.matchAll(/BT([\s\S]*?)ET/g)) {
            for (const t of bt[1].matchAll(/\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")/g)) {
                if (t[2] !== undefined) out.push(unescape(t[2]));
                else {
                    out.push(
                        [...t[1].matchAll(/\(((?:[^()\\]|\\.)*)\)|(-?\d+(?:\.\d+)?)/g)]
                            .map(p => (p[1] !== undefined ? unescape(p[1]) : Number(p[2]) < -200 ? " " : ""))
                            .join("")
                    );
                }
            }
            out.push("\n");
        }
    }
    return out.join("").replace(/[ \t]+\n/g, "\n");
}

async function readPdf(buffer) {
    for (const file of ["pdf-parse/lib/pdf-parse.js", "pdf-parse"]) {
        try {
            const mod = await import(file);
            if (typeof mod.default === "function") return String((await mod.default(buffer)).text || "");
            if (mod.PDFParse) {
                const parser = new mod.PDFParse({ data: buffer });
                return String((await parser.getText()).text || "");
            }
        } catch (error) {
            /* try the next option */
        }
    }
    return readPdfBasic(buffer);
}

const TEXT_EXT = /\.(txt|md|csv|tsv|json|xml|html?|css|js|mjs|ts|jsx|tsx|py|java|c|cpp|h|cs|go|rs|php|rb|sh|sql|yml|yaml|ini|toml|log|env|srt|vtt|rtf|tex)$/i;

export async function extractText(buffer, { mime = "", name = "" } = {}) {
    const lower = name.toLowerCase();
    let text = "";
    if (/pdf/.test(mime) || lower.endsWith(".pdf")) text = await readPdf(buffer);
    else if (/wordprocessingml/.test(mime) || lower.endsWith(".docx")) text = readDocx(buffer);
    else if (/presentationml/.test(mime) || lower.endsWith(".pptx")) text = readPptx(buffer);
    else if (/spreadsheetml/.test(mime) || lower.endsWith(".xlsx")) text = readXlsx(buffer);
    else if (/^text\//.test(mime) || /json|xml|javascript/.test(mime) || TEXT_EXT.test(lower)) text = buffer.toString("utf8");
    else {
        throw new Error(
            `I can't read ${name || mime || "that file type"} yet. I can read PDF, Word, PowerPoint, Excel and plain text or code files.`
        );
    }
    return text.replace(/\u0000/g, "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

// Long documents: read in pieces, keep the important parts, then answer.
export async function condense(text, question, limit = Number(process.env.CHAT_DOC_CHARS) || 12000) {
    if (text.length <= limit) return { text, note: "" };
    const size = 9000, maxChunks = 6;
    const chunks = [];
    for (let i = 0; i < text.length && chunks.length < maxChunks; i += size) chunks.push(text.slice(i, i + size));
    const parts = [];
    for (let i = 0; i < chunks.length; i++) {
        try {
            const summary = await askText({
                system: "You condense document sections. Keep names, numbers, dates, headings and key facts. Under 220 words.",
                user: `Question the reader cares about: ${question || "general summary"}\n\nSection ${i + 1} of ${chunks.length}:\n${chunks[i]}`,
                maxTokens: 500
            });
            parts.push(`[Part ${i + 1}] ${summary}`);
        } catch (error) {
            parts.push(`[Part ${i + 1}] ${chunks[i].slice(0, 800)}`);
        }
    }
    const covered = Math.min(text.length, size * maxChunks);
    return {
        text: parts.join("\n\n"),
        note: covered < text.length
            ? `Only the first ${covered.toLocaleString()} of ${text.length.toLocaleString()} characters were read.`
            : ""
    };
}

/* ------------------------------------------------------------------ */
/*  Web search and page reading                                         */
/* ------------------------------------------------------------------ */
const decodeHtml = s =>
    s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

async function googleSearch(query) {
    const key = process.env.GOOGLE_SEARCH_KEY, cx = process.env.GOOGLE_SEARCH_CX;
    if (!key || !cx) return null;
    const { data } = await axios.get("https://www.googleapis.com/customsearch/v1", {
        params: { key, cx, q: query, num: 5 }, timeout: 10000
    });
    return (data.items || []).map(i => `${i.title}\n${i.link}\n${i.snippet}`).join("\n\n") || null;
}

async function duckHtmlSearch(query) {
    const { data } = await axios.get("https://html.duckduckgo.com/html/", {
        params: { q: query }, timeout: 12000, headers: { "User-Agent": UA }
    });
    const results = [];
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(String(data))) && results.length < 5) {
        let url = m[1];
        const encoded = url.match(/uddg=([^&]+)/);
        if (encoded) url = decodeURIComponent(encoded[1]);
        results.push(`${decodeHtml(m[2])}\n${url}\n${decodeHtml(m[3])}`);
    }
    return results.join("\n\n") || null;
}

async function wikiSearch(query) {
    const { data } = await axios.get("https://en.wikipedia.org/w/api.php", {
        params: { action: "query", list: "search", srsearch: query, format: "json", srlimit: 4 },
        timeout: 10000, headers: { "User-Agent": UA }
    });
    return (data?.query?.search || [])
        .map(r => `${r.title}\nhttps://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}\n${decodeHtml(r.snippet)}`)
        .join("\n\n") || null;
}

async function serperSearch(query) {
    const key = process.env.SERPER_API_KEY;
    if (!key) return null;
    const { data } = await axios.post("https://google.serper.dev/search", { q: query, num: 5 }, {
        headers: { "X-API-KEY": key, "Content-Type": "application/json" }, timeout: 10000
    });
    return (data.organic || []).map(i => `${i.title}\n${i.link}\n${i.snippet || ""}`).join("\n\n") || null;
}

async function duckInstantSearch(query) {
    const { data } = await axios.get("https://api.duckduckgo.com/", {
        params: { q: query, format: "json", no_html: 1, skip_disambig: 1 }, timeout: 8000, headers: { "User-Agent": UA }
    });
    const out = [];
    if (data?.AbstractText) out.push(`${data.Heading || query}\n${data.AbstractURL}\n${data.AbstractText}`);
    for (const t of (data?.RelatedTopics || []).slice(0, 4)) {
        if (t?.Text && t?.FirstURL) out.push(`${t.Text}\n${t.FirstURL}`);
    }
    return out.join("\n\n") || null;
}

export async function webSearch(query) {
    for (const run of [googleSearch, serperSearch, duckHtmlSearch, duckInstantSearch, wikiSearch]) {
        try {
            const result = await run(query);
            if (result) return result.slice(0, 4000);
        } catch (error) {
            /* try the next source */
        }
    }
    return "No search results were found.";
}

export async function deepResearch(query) {
    const searchText = await webSearch(query);
    const urls = [...new Set([...searchText.matchAll(/https?:\/\/[^\s)>\]]+/g)].map(m => m[0]))].slice(0, 3);
    if (!urls.length) return searchText;
    const pages = await Promise.all(urls.map(async url => {
        try {
            const body = await readPage(url);
            return `SOURCE: ${url}\n${body.slice(0, 2200)}`;
        } catch (e) {
            return `SOURCE: ${url}\n(Could not read page: ${e.message})`;
        }
    }));
    return `SEARCH RESULTS:\n${searchText.slice(0, 1500)}\n\nPAGE CONTENTS:\n${pages.join("\n\n---\n\n")}`.slice(0, 7500);
}

function privateIp(ip) {
    if (net.isIPv6(ip)) return /^(::1|fc|fd|fe80)/i.test(ip);
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export async function readPage(url) {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error("Only http and https links are allowed");
    const host = parsed.hostname;
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("That address is not allowed");
    const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
    if (addresses.some(a => privateIp(a.address))) throw new Error("That address is not allowed");

    const { data } = await axios.get(url, {
        timeout: 15000, maxContentLength: 3 * 1024 * 1024, maxRedirects: 3, responseType: "text",
        headers: { "User-Agent": UA }, transformResponse: r => r
    });
    return String(data)
        .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<\/(p|div|h\d|li|tr|br)>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim()
        .slice(0, 8000);
}

export const ensureDir = dir => fs.ensureDirSync(dir);
export { path };