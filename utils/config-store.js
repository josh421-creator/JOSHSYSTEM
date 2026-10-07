import fs from "node:fs";
import path from "node:path";
export const configPath = path.join(process.cwd(), "cache", "config.json");
const fields = ["private", "admins", "whitelist", "unloadedCmds"];
export function saveRuntimeConfig(config) {
 const safe = Object.fromEntries(fields.filter(key => key in config).map(key => [key, config[key]]));
 fs.mkdirSync(path.dirname(configPath), { recursive: true });
 fs.writeFileSync(configPath + ".tmp", JSON.stringify(safe, null, 2), { mode: 0o600 });
 fs.renameSync(configPath + ".tmp", configPath);
}
export function loadRuntimeConfig() {
 if (!fs.existsSync(configPath)) return {};
 const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
 return Object.fromEntries(fields.filter(key => key in parsed).map(key => [key, parsed[key]]));
}
