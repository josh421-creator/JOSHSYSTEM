/**
 * n8n.js - n8n workflow & webhook integration for Josh System.
 *
 *   !n8n status                      show n8n integration status & inbound webhook endpoint
 *   !n8n list                        list saved n8n webhooks
 *   !n8n save <name> <url>           save a named n8n webhook URL
 *   !n8n trigger <name|url> [json]   trigger an n8n workflow webhook
 *   !n8n del <name>                  remove a saved webhook
 */
import axios from "axios";
import fs from "fs-extra";
import path from "node:path";
import { panel } from "../../utils/menu.js";

const STORE = path.join(process.cwd(), "cache", "n8n_workflows.json");

function loadFlows() {
    try {
        if (fs.existsSync(STORE)) return fs.readJsonSync(STORE);
    } catch {}
    return {};
}

function saveFlows(flows) {
    fs.ensureDirSync(path.dirname(STORE));
    fs.writeJsonSync(STORE, flows, { spaces: 2 });
}

export default {
    config: {
        name: "n8n",
        aliase: ["webhook", "flow", "workflow"],
        description: "🔗 Trigger and manage n8n workflows and webhooks",
        category: "admin",
        role: 4,
        cooldown: 3,
        usage: "!n8n <status | list | save <name> <url> | trigger <name|url> [json] | del <name>>"
    },

    onRun: async function ({ args, message, threadID, senderID }) {
        const sub = (args[0] || "status").toLowerCase();
        const flows = loadFlows();

        if (sub === "status") {
            const port = global.client.config?.PORT || 7030;
            const defaultUrl = process.env.N8N_WEBHOOK_URL || "(not set)";
            const tokenSet = process.env.API_TOKEN ? "configured" : "missing (set API_TOKEN in .env)";
            return message.reply(panel("n8n / Automation Hub", [
                `Default webhook: ${defaultUrl}`,
                `Saved workflows: ${Object.keys(flows).length}`,
                `Inbound endpoint: POST http://127.0.0.1:${port}/webhook/:id`,
                `Auth header: Authorization: Bearer <API_TOKEN> (${tokenSet})`,
                "",
                "Use !n8n save <name> <url> or !n8n trigger <name|url> [json]."
            ], "Josh System · n8n"));
        }

        if (sub === "list") {
            const entries = Object.entries(flows);
            if (!entries.length) return message.reply("🔗 No saved n8n webhooks yet. Use `!n8n save <name> <url>`.");
            return message.reply(panel("n8n / Saved Workflows", entries.map(([k, v]) => `• ${k}: ${v}`)));
        }

        if (sub === "save") {
            const name = (args[1] || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
            const url = args[2];
            if (!name || !url || !/^https?:\/\//i.test(url)) {
                return message.reply("Usage: `!n8n save <name> <https://...>`");
            }
            flows[name] = url;
            saveFlows(flows);
            return message.reply(`✅ Saved n8n workflow *${name}* → ${url}`);
        }

        if (sub === "del" || sub === "delete" || sub === "rm") {
            const name = (args[1] || "").toLowerCase();
            if (!flows[name]) return message.reply(`❌ Workflow "${name}" not found.`);
            delete flows[name];
            saveFlows(flows);
            return message.reply(`🗑️ Removed workflow *${name}*.`);
        }

        if (sub === "trigger" || sub === "run") {
            const target = args[1] || process.env.N8N_WEBHOOK_URL;
            if (!target) return message.reply("Provide a workflow name, webhook URL, or set N8N_WEBHOOK_URL in .env.");
            const url = /^https?:\/\//i.test(target) ? target : flows[target.toLowerCase()];
            if (!url) return message.reply(`❌ Unknown workflow "${target}". Use \`!n8n list\`.`);

            const rawBody = args.slice(2).join(" ").trim();
            let payload = { source: "joshsystem", threadID, senderID, timestamp: new Date().toISOString() };
            if (rawBody) {
                try { payload = { ...payload, ...JSON.parse(rawBody) }; }
                catch { payload.text = rawBody; }
            }

            try {
                const res = await axios.post(url, payload, { timeout: 15000, validateStatus: () => true });
                const body = typeof res.data === "string" ? res.data : JSON.stringify(res.data, null, 2);
                return message.reply(panel("n8n / Triggered", [
                    `Status: HTTP ${res.status}`,
                    `Response: ${String(body || "(empty)").slice(0, 1200)}`
                ]));
            } catch (error) {
                return message.reply(`⚠️ n8n trigger failed: ${error.message}`);
            }
        }

        return message.reply("Usage: `!n8n <status | list | save <name> <url> | trigger <name|url> [json] | del <name>>`");
    }
};
