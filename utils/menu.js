// ╔══════════════════════════════════════════════╗
// ║       JOSH SYSTEM  ·  UI Panel Library       ║
// ╚══════════════════════════════════════════════╝

const TOP    = "╔══════════════════════════════╗";
const MID    = "╠══════════════════════════════╣";
const BOT    = "╚══════════════════════════════╝";
const LINE   = "┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄";

export function panel(title, rows, footer = "💬 !help  ·  Josh System") {
    const titleLine = `✦ ${title.toUpperCase()} ✦`;
    const body = rows.map(r => r === "" ? LINE : r).join("\n");
    return [TOP, titleLine, MID, body, MID, footer, BOT].join("\n");
}

export const clean = value =>
    String(value || "").replace(/[*_~\x60\r\n]/g, "").slice(0, 80);

export const numbered = rows =>
    rows.map((row, index) => `${String(index + 1).padStart(2, "0")}  ${row}`);

export function usageText(command) {
    const config = command.config;
    const aliases = config.aliases || config.aliase || [];
    const names = [config.name, ...(Array.isArray(aliases) ? aliases : [aliases])];
    const roots = names
        .map(name => String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|");
    const pattern = new RegExp(
        `(^|[\\s|])[!.*]?(${roots})(?=$|[\\s|<\\[])`,
        "g"
    );
    return String(config.usage || config.guide || config.name)
        .replace(/\{p\}/g, "!")
        .replace(pattern, "$1!$2");
}

export function startupPanel({ version, modules, runtime = process.versions.node }) {
    return panel("🚀 Boot Console", [
        `⚙️  BUILD    v${version}`,
        `🟢 RUNTIME  Node.js ${runtime}`,
        `📦 MODULES  ${modules} loaded`,
        "",
        `📡 SESSION  Connecting to WhatsApp`,
        `⌨️  INPUT    !commands only`,
        `🔒 POLICY   Chats disabled until !on`,
        "",
        "Link your account using the private code or QR below."
    ], "Josh System · Operator runtime").replace(/\*/g, "");
}
