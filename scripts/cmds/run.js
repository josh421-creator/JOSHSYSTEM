import axios from "axios";
import fs from "fs-extra";
import path from "node:path";
import { panel } from "../../utils/menu.js";
import { findMedia, downloadMedia } from "../../utils/ai.js";

const API = "https://wandbox.org/api";
const COMPILER_CACHE_FILE = path.join(process.cwd(), "cache", "wandbox-compilers.json");
const COMPILER_CACHE_TTL = 10 * 60 * 1000;
const COMPILER_CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const MAX_COMPILER_CACHE_BYTES = 1024 * 1024;

function normalizeCompilers(items) {
    if (!Array.isArray(items)) return [];
    return items.slice(0, 5000).filter(item =>
        item && typeof item.name === "string" && typeof item.language === "string"
    ).map(item => ({
        name: item.name.slice(0, 120),
        language: item.language.slice(0, 80)
    }));
}

function readCompilerCache() {
    try {
        const raw = fs.readFileSync(COMPILER_CACHE_FILE, "utf8");
        if (Buffer.byteLength(raw, "utf8") > MAX_COMPILER_CACHE_BYTES) return { at: 0, data: null };
        const saved = JSON.parse(raw);
        const at = Number(saved?.at);
        const data = normalizeCompilers(saved?.data);
        if (!Number.isFinite(at) || at <= 0 || Date.now() - at > COMPILER_CACHE_MAX_AGE || !data.length) {
            return { at: 0, data: null };
        }
        return { at, data };
    } catch {
        return { at: 0, data: null };
    }
}
const MAX_CODE = 12000;
const MAX_CODE_BYTES = 48 * 1024;
const MAX_INPUT = 4000;
const MAX_INPUT_BYTES = 16 * 1024;
const SOURCE_FILE_RE = /\.(txt|c|h|i|cc|cpp|cxx|hh|hpp|hxx|m|mm|js|mjs|cjs|jsx|ts|mts|cts|tsx|py|pyw|pyi|go|rs|java|kt|kts|cs|fs|fsi|fsx|vb|swift|php|phtml|rb|rake|gemspec|sh|bash|zsh|lua|luau|pl|pm|sql|r|rmd|scala|sc|dart|ex|exs|clj|cljs|cljc|edn|hs|lhs|ml|mli|pas|pp|jl|f|for|ftn|f77|f90|f95|f03|f08|cob|cbl|asm|s|sol|vy|zig|nim|cr|d|di|v|sv|svh|vhd|vhdl|scm|ss|lisp|lsp|el|rkt|ps1|psm1|bat|cmd|groovy|gvy|gradle|erl|hrl|es|escript|elm|idr|purs|t|tcl|awk|fish|nix)$/i;
const MAX_OUTPUT = 3600;
const MAX_WAITING_COMPILES = 3;
let compilerCache = readCompilerCache();
let compilerFetch = null;
let compilerRetryAt = 0;
let activeCompiles = 0;
const compileQueue = [];

const aliases = {
    cpp: "c++", cxx: "c++", cplusplus: "c++",
    js: "javascript", node: "javascript", nodejs: "javascript",
    py: "python", golang: "go", cs: "csharp", "c#": "csharp",
    rs: "rust", rb: "ruby", kt: "kotlin"
};
const normalize = value => {
    const key = String(value || "").trim().toLowerCase().replace(/\s+/g, "");
    return aliases[key] || key;
};

async function getCompilers() {
    if (compilerCache.data && Date.now() - compilerCache.at < COMPILER_CACHE_TTL) return compilerCache.data;
    if (compilerFetch) return compilerFetch;
    if (compilerRetryAt > Date.now()) {
        if (compilerCache.data && Date.now() - compilerCache.at <= COMPILER_CACHE_MAX_AGE) return compilerCache.data;
        throw new Error("Compiler list was unavailable.");
    }

    compilerFetch = (async () => {
        try {
            const response = await axios.get(`${API}/list.json`, { timeout: 8000, maxContentLength: 2_000_000 });
            const data = normalizeCompilers(response.data);
            if (!data.length) throw new Error("Compiler list was unavailable.");
            const at = Date.now();
            compilerCache = { at, data };
            compilerRetryAt = 0;
            const raw = JSON.stringify({ at, data });
            if (Buffer.byteLength(raw, "utf8") <= MAX_COMPILER_CACHE_BYTES) {
                fs.outputFile(COMPILER_CACHE_FILE, raw).catch(() => {});
            }
            return data;
        } catch (error) {
            compilerRetryAt = Date.now() + 60_000;
            if (compilerCache.data && Date.now() - compilerCache.at <= COMPILER_CACHE_MAX_AGE) return compilerCache.data;
            throw error;
        }
    })();
    try { return await compilerFetch; }
    finally { compilerFetch = null; }
}

function startCompile(job) {
    activeCompiles++;
    Promise.resolve().then(job.run).then(job.resolve, job.reject).then(() => {
        activeCompiles--;
        const next = compileQueue.shift();
        if (next) startCompile(next);
    });
}

function compileWithLimit(run) {
    return new Promise((resolve, reject) => {
        const job = { run, resolve, reject };
        if (activeCompiles === 0 && !compileQueue.length) {
            startCompile(job);
        } else if (compileQueue.length >= MAX_WAITING_COMPILES) {
            const error = new Error("The public compiler is busy; try again shortly.");
            error.code = "WANDBOX_QUEUE_FULL";
            reject(error);
        } else {
            compileQueue.push(job);
        }
    });
}

function compilerFor(compilers, requested) {
    const language = normalize(requested);
    const exact = compilers.find(item => normalize(item.name) === language);
    if (exact) return exact;
    const matches = compilers.filter(item => normalize(item.language) === language);
    if (!matches.length) return null;
    return matches.find(item => /(?:head|latest)$/i.test(item.name || "")) || matches[0];
}

const clip = value => String(value || "").trim().slice(0, MAX_OUTPUT);

export default {
    config: {
        name: "run",
        cooldown: 8,
        aliases: ["code", "exec", "execute"],
        description: "Compile and run code with a listed language runtime; supports stdin input",
        category: "utility",
        usage: `${global.client.config.PREFIX}run languages | <language> [--stdin input --] [code or reply]`
    },

    async onRun({ sock, event, args }) {
        const chatId = event.key.remoteJid;
        const quoted = event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const language = args[0]?.trim();
        if (["languages", "list", "--languages"].includes(String(language || "").toLowerCase())) {
            try {
                const compilers = await getCompilers();
                const languages = [...new Set(compilers.map(item => String(item.language || "").trim()).filter(Boolean))]
                    .sort((a, b) => a.localeCompare(b));
                return sock.sendMessage(chatId, {
                    text: panel("Code / Available languages", [
                        ...languages,
                        "",
                        "Use !run <language or compiler> [--stdin input --] [code or reply].",
                        "Use !run compilers [filter] to view exact compiler names."
                    ], "Josh System · Wandbox")
                }, { quoted: event });
            } catch {
                return sock.sendMessage(chatId, { text: "The public compiler list is unavailable right now." }, { quoted: event });
            }
        }

        if (String(language || "").toLowerCase() === "compilers") {
            try {
                const filter = args.slice(1).join(" ").trim().toLowerCase().slice(0, 80);
                const compilers = (await getCompilers())
                    .filter(item => !filter ||
                        item.name.toLowerCase().includes(filter) ||
                        item.language.toLowerCase().includes(filter))
                    .sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name));
                if (!compilers.length) {
                    return sock.sendMessage(chatId, {
                        text: "No hosted compiler matches that filter. Try !run compilers or !run compilers <language>."
                    }, { quoted: event });
                }
                const shown = compilers.slice(0, 18).map(item =>
                    (item.language.slice(0, 60) + " · " + item.name.slice(0, 100))
                );
                if (compilers.length > shown.length) {
                    shown.push("", "Showing 18 of " + compilers.length + ". Filter with !run compilers <language or compiler name>.");
                }
                shown.push("", "Run with !run <compiler name> <code>.");
                return sock.sendMessage(chatId, {
                    text: panel("Code / Hosted compilers", shown, "Josh System · Wandbox")
                }, { quoted: event });
            } catch {
                return sock.sendMessage(chatId, { text: "The public compiler list is unavailable right now." }, { quoted: event });
            }
        }

        const tokens = args.slice(1);
        const separator = tokens.indexOf("--");
        let stdin = "";
        let code = "";
        if (separator >= 0) {
            const before = tokens.slice(0, separator);
            if (before.length && before[0] !== "--stdin") {
                return sock.sendMessage(chatId, { text: "Use !run <language> --stdin <input> -- <code>." }, { quoted: event });
            }
            if (before[0] === "--stdin") stdin = before.slice(1).join(" ");
            code = tokens.slice(separator + 1).join(" ");
        } else {
            code = tokens.join(" ");
        }
        if (!code.trim() && quoted) {
            code = quoted.conversation || quoted.extendedTextMessage?.text || quoted.imageMessage?.caption || "";
        }
        if (!code.trim()) {
            const media = findMedia(event);
            if (media?.kind === "document" && SOURCE_FILE_RE.test(media.name || "")) {
                try {
                    const buffer = await downloadMedia(media, sock, MAX_CODE_BYTES);
                    if (buffer.includes(0)) {
                        return sock.sendMessage(chatId, { text: "That source file contains binary data; send a plain-text source file instead." }, { quoted: event });
                    }
                    code = buffer.toString("utf8").replace(/^\uFEFF/, "");
                } catch (error) {
                    return sock.sendMessage(chatId, { text: "Could not read that source file: " + String(error.message || "download failed").slice(0, 180) }, { quoted: event });
                }
            }
        }

        if (!language || !code.trim()) {
            return sock.sendMessage(chatId, {
                text: panel("Code / Runner", [
                    "!run <language> <code>",
                    "Or reply to code with !run <language>.",
                    "Example: !run python print(2 + 2)",
                    "",
                    "Uses a public code service. Do not send passwords, API keys, or private code."
                ])
            }, { quoted: event });
        }
        if (code.length > MAX_CODE || Buffer.byteLength(code, "utf8") > MAX_CODE_BYTES) {
            return sock.sendMessage(chatId, { text: `Code is limited to ${MAX_CODE.toLocaleString()} characters (and ${MAX_CODE_BYTES.toLocaleString()} bytes) per run.` }, { quoted: event });
        }
        if (stdin.length > MAX_INPUT || Buffer.byteLength(stdin, "utf8") > MAX_INPUT_BYTES) {
            return sock.sendMessage(chatId, { text: `Input is limited to ${MAX_INPUT.toLocaleString()} characters (and ${MAX_INPUT_BYTES.toLocaleString()} bytes) per run.` }, { quoted: event });
        }

        try {
            await sock.sendMessage(chatId, { react: { text: "⏳", key: event.key } });
            const compilers = await getCompilers();
            const compiler = compilerFor(compilers, language);
            if (!compiler) throw new Error(`No hosted compiler is listed for "${language}".`);

            const response = await compileWithLimit(() => axios.post(`${API}/compile.json`, {
                compiler: compiler.name,
                code,
                stdin,
                options: ""
            }, {
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                timeout: 20000,
                maxContentLength: 64000,
                maxBodyLength: MAX_CODE_BYTES + MAX_INPUT_BYTES + 2000
            }));

            const result = response.data || {};
            const sections = [
                result.compiler_error && `Compile error:\n${clip(result.compiler_error)}`,
                result.compiler_output && `Compiler output:\n${clip(result.compiler_output)}`,
                result.program_error && `Runtime error:\n${clip(result.program_error)}`,
                result.program_output && `Program output:\n${clip(result.program_output)}`
            ].filter(Boolean);
            const output = (sections.join("\n\n") || "Finished with no output.").slice(0, MAX_OUTPUT);
            const status = result.status ? ` · status ${String(result.status).slice(0, 40)}` : "";
            await sock.sendMessage(chatId, {
                text: panel("Code / Execution result", [
                    `Language: ${compiler.language || language} · ${compiler.name}${status}`,
                    "",
                    output
                ], "Josh System · Wandbox")
            }, { quoted: event });
            await sock.sendMessage(chatId, { react: { text: "✅", key: event.key } });
        } catch (error) {
            await sock.sendMessage(chatId, { react: { text: "❌", key: event.key } });
            const reason = error.code === "WANDBOX_QUEUE_FULL" || error.response?.status === 429
                ? "The public compiler is busy. Try again later."
                : String(error.message || "").includes("listed")
                    ? String(error.message)
                    : "The public compiler service is unavailable right now.";
            await sock.sendMessage(chatId, { text: `❌ *Execution unavailable*\n${reason}` }, { quoted: event });
        }
    }
};
