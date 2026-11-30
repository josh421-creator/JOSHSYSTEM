/**
 * build.js - v0 / Lovable-grade modern website & app zip builder.
 *   !build <project name> | <detailed description>
 *   !v0 <project name> | <detailed description>
 */
import { panel } from "../../utils/menu.js";

export default {
    config: {
        name: "build",
        aliase: ["v0", "lovable", "webapp"],
        description: "🏗️ Build a modern v0/Lovable-grade website or app and send it as a .zip",
        category: "ai",
        role: 0,
        cooldown: 10,
        usage: "!build <name> | <description>  (or !build <description>)"
    },

    onRun: async function (context) {
        const raw = context.args.join(" ").trim();
        if (!raw) {
            return context.message.reply(panel("🏗️ App & Website Builder", [
                "Creates a complete modern Tailwind + JS project in a .zip file.",
                "",
                "!build <name> | <brief>",
                "!build SmartZed | Student notes & quiz dashboard with dark mode",
                "!v0 Portfolio | Minimalist developer portfolio with animations"
            ], "Josh System · v0/Lovable Engine"));
        }

        if (typeof global.client.buildProject !== "function") {
            return context.message.reply("⚠️ Builder engine is not loaded yet.");
        }

        const parts = raw.split("|");
        const name = parts.length > 1 ? parts[0].trim() : raw.split(/\s+/).slice(0, 3).join("-");
        const brief = parts.length > 1 ? parts.slice(1).join("|").trim() : raw;

        try {
            const summary = await global.client.buildProject(context, { name, brief });
            if (summary) await context.message.reply(`✅ ${summary}`);
        } catch (error) {
            await context.message.reply(`⚠️ Build failed: ${String(error.message).slice(0, 220)}`);
        }
    }
};
