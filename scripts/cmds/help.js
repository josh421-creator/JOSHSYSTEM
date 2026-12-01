import { authorize, roleName, minimumLevel } from "../../utils/access.js";
import { panel, clean, usageText } from "../../utils/menu.js";
import { levels } from "../../utils/policy.js";

export default {
    config: {
        name: "help",
        aliases: ["h", "commands", "menu", "start"],
        category: "general",
        description: "📋 Open the command console or inspect a module",
        usage: "help [category|command]",
        cooldown: 2,
        maintainer: "Josh"
    },

    async onRun(context) {
        const visible = [];
        for (const command of global.client.commands.values()) {
            if (await authorize(command, context)) visible.push(command);
        }

        const selection = context.args[0]?.replace(/^!/, "").toLowerCase();
        const command =
            selection &&
            (global.client.commands.get(selection) ||
                global.client.aliases.get(selection));

        // Single command detail
        if (command) {
            if (!await authorize(command, context)) return;
            const cfg = command.config;
            const level = Object.keys(levels).find(
                x => levels[x] === minimumLevel(command)
            );
            return context.message.reply(
                panel(`🔍 Module · ${cfg.name}`, [
                    `🔐 ACCESS   ${level.toUpperCase()}${cfg.role === 2 ? " · GROUP ONLY" : ""}`,
                    `📂 CATEGORY ${(cfg.category || "general").toUpperCase()}`,
                    "",
                    cfg.description || "Josh System module.",
                    "",
                    "📖 *Usage*",
                    usageText(command),
                    "",
                    `⏱️ COOLDOWN ${cfg.cooldown ?? cfg.countDown ?? cfg.countdown ?? 0}s`
                ], "⬅️ Back: !help")
            );
        }

        const CATEGORY_ICONS = {
            general: "🏠", media: "🎬", fun: "😄", games: "🎮",
            ai: "🤖", utility: "🛠️", owner: "👑", study: "📚",
            economy: "💰", group: "👥", "ai-image-gen": "🎨",
            moderation: "🛡️", social: "💬", security: "🔐", admin: "⚙️"
        };

        const categories = [
            ...new Set(visible.map(c => (c.config.category || "general").toLowerCase()))
        ].sort();

        // Category listing
        if (selection && categories.includes(selection)) {
            const rows = visible
                .filter(c => (c.config.category || "general").toLowerCase() === selection)
                .sort((a, b) => a.config.name.localeCompare(b.config.name))
                .map(c => `!${c.config.name} — ${clean(c.config.description || "Open module")}`);
            return context.message.reply(
                panel(
                    `${CATEGORY_ICONS[selection] || "📁"} Directory · ${selection}`,
                    rows,
                    "🔍 Inspect: !help <command>  ⬅️ Back: !help"
                )
            );
        }

        if (selection) return; // unknown category — ignore silently

        // Main command console
        const uptime = Math.floor((Date.now() - global.client.startTime) / 60000);
        return context.message.reply(
            panel("⚡ Command Console", [
                `👤 OPERATOR  ${clean(context.event.pushName || "User")}`,
                `🔑 ACCESS    ${roleName(context).toUpperCase()}`,
                `🟢 SESSION   ONLINE · ${Number.isFinite(uptime) ? uptime : 0}m uptime`,
                `📢 SCOPE     This enabled chat`,
                "",
                "📂 *Module Directories*",
                ...categories.map(c => {
                    const count = visible.filter(
                        v => (v.config.category || "general").toLowerCase() === c
                    ).length;
                    return `${CATEGORY_ICONS[c] || "📁"} !help ${c} · ${count} ${count === 1 ? "module" : "modules"}`;
                }),
                "",
                "⚡ *Quick Commands*",
                "!help <command> — Syntax & requirements",
                "!chat goal <task> — Run in background",
                "!chat goals | !chat cancel <ID> — Check or stop a goal",
                "!build <name> | <brief> — v0/Lovable zip",
                "!research <query> — Deep Google research",
                "!tutor <topic> — Beginner lesson with an SVG diagram",
                "!sec | !n8n | !shell — Security, flows, terminal",
                "",
                "✨ Only your permitted modules are shown."
            ], "Josh System v3.0 · Singularity Console")
        );
    }
};
