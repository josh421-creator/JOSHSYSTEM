import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs-extra";
import utils from "../utils/utils.js";
test("all command modules load without optional API keys", async () => {
 global.client={config:await fs.readJson(new URL("../config.json",import.meta.url)),commands:new Map(),aliases:new Map(),events:new Map(),cooldowns:new Map(),replies:new Map(),reactions:new Map()};
 await utils.loadAll();
 const files=(await fs.readdir(new URL("../scripts/cmds",import.meta.url))).filter(name=>name.endsWith(".js"));
 assert.equal(global.client.commands.size,files.length);
 for(const name of ["help","prefix","manager","chess","minesweeper","sticker","admin","eval","shell"]) assert.ok(global.client.commands.has(name),name);
 for (const name of ["start", "menu"]) assert.equal(global.client.aliases.get(name), global.client.commands.get("help"));
 for (const name of ["status", "ping"]) assert.equal(global.client.aliases.get(name), global.client.commands.get("stats"));
 assert.equal(global.client.aliases.get("groupchat"), global.client.commands.get("group"));
 assert.equal(global.client.aliases.get("ginfo"), global.client.commands.get("groupinfo"));
 assert.ok(!global.client.aliases.has("group") && !global.client.aliases.has("thread"), "canonical group commands must not be shadowed by aliases");
});
