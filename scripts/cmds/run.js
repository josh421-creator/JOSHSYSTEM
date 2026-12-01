import axios from "axios";
import { panel } from "../../utils/menu.js";

const API = "https://wandbox.org/api";
const MAX_CODE = 12000;
const MAX_OUTPUT = 3600;
let compilerCache = { at: 0, data: null };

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
    if (compilerCache.data && Date.now() - compilerCache.at < 10 * 60 * 1000) return compilerCache.data;
    const response = await axios.get(`${API}/list.json`, { timeout: 8000, maxContentLength: 2_000_000 });
    if (!Array.isArray(response.data)) throw new Error("Compiler list was unavailable.");
    compilerCache = { at: Date.now(), data: response.data };
    return compilerCache.data;
}

function compilerFor(compilers, requested) {
    const language = normalize(requested);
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
        description: "Compile and run a short code example with an available language runtime",
        category: "utility",
        usage: `${global.client.config.PREFIX}run <language> [code] (or reply to code)`
    },

    async onRun({ sock, event, args }) {
        const chatId = event.key.remoteJid;
        const quoted = event.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const language = args[0]?.trim();
        const code = quoted
            ? quoted.conversation || quoted.extendedTextMessage?.text || quoted.imageMessage?.caption || ""
            : args.slice(1).join(" ");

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
        if (code.length > MAX_CODE) {
            return sock.sendMessage(chatId, { text: `Code is limited to ${MAX_CODE.toLocaleString()} characters per run.` }, { quoted: event });
        }

        try {
            await sock.sendMessage(chatId, { react: { text: "⏳", key: event.key } });
            const compilers = await getCompilers();
            const compiler = compilerFor(compilers, language);
            if (!compiler) throw new Error(`No hosted compiler is listed for "${language}".`);

            const response = await axios.post(`${API}/compile.json`, {
                compiler: compiler.name,
                code,
                stdin: "",
                options: ""
            }, {
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                timeout: 20000,
                maxContentLength: 64000,
                maxBodyLength: MAX_CODE + 2000
            });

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
            const reason = error.response?.status === 429
                ? "The public compiler is busy. Try again later."
                : String(error.message || "").includes("listed")
                    ? String(error.message)
                    : "The public compiler service is unavailable right now.";
            await sock.sendMessage(chatId, { text: `❌ *Execution unavailable*\n${reason}` }, { quoted: event });
        }
    }
};
