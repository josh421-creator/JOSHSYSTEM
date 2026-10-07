import test, { before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import db from "../utils/data.js";
import messageHandler from "../handler/messagehandler.js";
import { freshPolicy, chatKey } from "../utils/policy.js";
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "josh-test-"));
before(async () => { process.env.JOSH_POLICY_PATH=path.join(testDir,"policy.json"); process.env.SQLITE_PATH=path.join(testDir,"data.sqlite"); await db.initSQLite(); });
after(async () => { await db.close(); fs.rmSync(testDir,{recursive:true,force:true}); });
function setup(enabled = true) {
 let runs=0;const sent=[];
 const sock={user:{id:"260970000001:2@s.whatsapp.net",lid:"10001:2@lid"},sendMessage:async(jid,data)=>{sent.push(data);return {key:{id:"out"}}}};
 global.client={config:{private:false,admins:[],whitelist:{status:false,ids:[]}},mainNumber:"260970000001",activeSockets:new Map([["260970000001",sock]]),accountSettings:{"260970000001":{prefix:"*"}},pausedAccounts:new Set(),commands:new Map([["ping",{config:{name:"ping",role:0},onRun:()=>{runs++}}]]),aliases:new Map(),cooldowns:new Map(),replies:new Map(),reactions:new Map()};
 global.client.policy=freshPolicy();
 if(enabled)global.client.policy.enabledChats.push(chatKey({sock,threadID:"30003@lid",event:{key:{}}}));
 db.isUserBanned=async()=>false;db.isGroupBanned=async()=>false;
 const invoke=(text,context={})=>messageHandler({sock,log:{error:()=>{}},event:{key:{id:"in",remoteJid:"30003@lid",...context.key},message:context.message||{conversation:text},pushName:"Guest"}});
 return {invoke,sent,sock,runs:()=>runs};
}
test("bare text, alternate prefixes, whitespace and reactions are ignored",async()=>{
 const c=setup();
 for(const input of ["ping","prefix","*ping",".ping"," !ping","hello Josh","!"])await c.invoke(input);
 await c.invoke("",{message:{reactionMessage:{text:"👍",key:{id:"out"}}}});
 assert.equal(c.runs(),0);assert.equal(c.sent.length,0);
});
test("! triggers a command regardless of old saved prefix settings",async()=>{
 const c=setup();await c.invoke("!ping");assert.equal(c.runs(),1);
});
test("interactive replies require ! and strip it before the callback",async()=>{
 const c=setup();let answer;
 global.client.commands.set("menu",{config:{name:"menu",role:0},onReply:({args})=>{answer=args}});
 global.client.replies.set("question",{commandName:"menu",author:"30003@lid"});
 const context={message:{extendedTextMessage:{text:"1",contextInfo:{stanzaId:"question"}}}};
 await c.invoke("",context);assert.equal(answer,undefined);assert.equal(global.client.replies.has("question"),true);
 context.message.extendedTextMessage.text="!1";
 await c.invoke("",context);assert.equal(answer,"1");
});
test("another user cannot consume an owner's pending reply",async()=>{
 const c=setup();let runs=0;
 global.client.commands.set("menu",{config:{name:"menu",role:3},onReply:()=>runs++});
 global.client.replies.set("question",{commandName:"menu",author:"10001@lid"});
 await c.invoke("",{message:{extendedTextMessage:{text:"!1",contextInfo:{stanzaId:"question"}}}});
 assert.equal(runs,0);assert.equal(global.client.replies.has("question"),true);
});

test("unknown !words remain silent in an enabled chat",async()=>{
 const c=setup();await c.invoke("!banana");await c.invoke("!HELLO");
 assert.equal(c.sent.length,0);assert.equal(c.runs(),0);
});
test("a new private chat is disabled even for valid commands",async()=>{
 const c=setup(false);await c.invoke("!ping");assert.equal(c.runs(),0);assert.equal(c.sent.length,0);
});
test("only an authorized operator can enable a private chat",async()=>{
 const c=setup(false);
 const on=(await import("../scripts/cmds/on.js")).default;
 global.client.commands.set("on",on);
 await c.invoke("!on");assert.equal(c.sent.length,0);
 await c.invoke("!on",{key:{fromMe:true}});assert.equal(c.sent.length,1);
 await c.invoke("!ping");assert.equal(c.runs(),1);
});
test("off stays silent until on is authorized again",async()=>{
 const c=setup();
 global.client.commands.set("off",(await import("../scripts/cmds/off.js")).default);
 await c.invoke("!off",{key:{fromMe:true}});
 const count=c.sent.length;await c.invoke("!ping");assert.equal(c.runs(),0);assert.equal(c.sent.length,count);
});
test("unauthorized high-level commands do not reveal an access error",async()=>{
 const c=setup();global.client.commands.set("shell",{config:{name:"shell",role:3},onRun:()=>{throw new Error("Must not run")}});
 await c.invoke("!shell whoami");assert.equal(c.sent.length,0);
});
test("a persistent ban overrides a delegated administrator role",async()=>{
 const c=setup();global.client.policy.users["30003@lid"]="admin";global.client.policy.banned.push("30003@lid");
 await c.invoke("!ping");assert.equal(c.runs(),0);assert.equal(c.sent.length,0);
});
test("phone-number bans match a sender whose incoming ID is a LID",async()=>{
 const c=setup();c.sock.signalRepository={lidMapping:{getPNForLID:async()=>"260970000003@s.whatsapp.net"}};
 global.client.policy.banned.push("260970000003@s.whatsapp.net");
 await c.invoke("!ping");assert.equal(c.runs(),0);assert.equal(c.sent.length,0);
});
test("number targets work in a private chat without pretending to be the sender",async()=>{
 const c=setup();let target,actor;
 c.sock.onWhatsApp=async()=>[{exists:true,jid:"260970000007@s.whatsapp.net"}];
 global.client.commands.set("profile",{config:{name:"profile",role:0},onRun:context=>{target=context.event.message.extendedTextMessage.contextInfo.mentionedJid[0];actor=context.senderID}});
 await c.invoke("!profile @260970000007");
 assert.equal(target,"260970000007@s.whatsapp.net");assert.equal(actor,"30003@lid");
});
test("chat enablement is isolated between DM, group and linked account",async()=>{
 const c=setup();
 await c.invoke("!ping",{key:{remoteJid:"separate@g.us",participant:"30003@lid"}});
 assert.equal(c.runs(),0);
});

test("group administrators can enable an otherwise disabled group",async()=>{
 const c=setup(false);c.sock.groupMetadata=async()=>({participants:[{id:"30003@lid",admin:"admin"}]});
 global.client.commands.set("on",(await import("../scripts/cmds/on.js")).default);
 const key={remoteJid:"g@g.us",participant:"30003@lid"};
 await c.invoke("!on",{key});await c.invoke("!ping",{key});
 assert.equal(c.runs(),1);assert.equal(c.sent.length,1);
});
test("phone/LID chat aliases resolve to the same enabled conversation",async()=>{
 const c=setup(false);c.sock.signalRepository={lidMapping:{getPNForLID:async()=>"260970000003@s.whatsapp.net"}};
 global.client.commands.set("on",(await import("../scripts/cmds/on.js")).default);
 await c.invoke("!on",{key:{fromMe:true,remoteJidAlt:"260970000003@s.whatsapp.net"}});
 await c.invoke("!ping");assert.equal(c.runs(),1);
});
test("invalid structured menu selections are silent and retain the prompt",async()=>{
 const c=setup();let replies=0;
 global.client.commands.set("manager",{config:{name:"manager",role:3},onReply:()=>replies++});
 global.client.replies.set("question",{commandName:"manager",author:"10001@lid",step:"main_menu"});
 await c.invoke("",{key:{fromMe:true},message:{extendedTextMessage:{text:"!banana",contextInfo:{stanzaId:"question"}}}});
 assert.equal(replies,0);assert.equal(c.sent.length,0);assert.ok(global.client.replies.has("question"));
});
test("an administrator cannot use number targeting to block the owner",async()=>{
 const c=setup();let blocked=0;
 global.client.policy.users["30003@lid"]="admin";
 c.sock.onWhatsApp=async()=>[{exists:true,jid:"260970000001@s.whatsapp.net"}];
 global.client.commands.set("block",{config:{name:"block",role:1},onRun:()=>blocked++});
 await c.invoke("!block 260970000001");
 assert.equal(blocked,0);assert.equal(c.sent.length,0);
});
test("the menu omits owner-only modules for ordinary users",async()=>{
 const c=setup();global.client.startTime=Date.now();
 global.client.commands.set("help",(await import("../scripts/cmds/help.js")).default);
 global.client.commands.set("shell",{config:{name:"shell",role:3,category:"owner"},onRun:()=>{}});
 await c.invoke("!help owner");assert.equal(c.sent.length,0);
 await c.invoke("!help");assert.equal(c.sent.length,1);assert.ok(!c.sent[0].text.includes("!help owner"));
});

test("menu categories are normalized and mixed-case modules stay reachable",async()=>{
 const c=setup();global.client.startTime=Date.now();
 global.client.commands.set("help",(await import("../scripts/cmds/help.js")).default);
 global.client.commands.set("lesson",{config:{name:"lesson",category:"Study",role:0,description:"Lesson"},onRun:()=>{}});
 await c.invoke("!help study");
 assert.equal(c.sent.length,1);assert.ok(c.sent[0].text.includes("!lesson"));
});

test("the start menu alias stays silent until its chat is enabled", async () => {
 const c = setup(false), help = (await import("../scripts/cmds/help.js")).default;
 global.client.startTime = Date.now();
 global.client.commands.set("help", help); global.client.aliases.set("start", help);
 global.client.commands.set("on", (await import("../scripts/cmds/on.js")).default);
 await c.invoke("!start"); assert.equal(c.sent.length, 0);
 await c.invoke("!on", { key: { fromMe: true } });
 await c.invoke("!start");
 assert.equal(c.sent.length, 2); assert.ok(c.sent[1].text.includes("COMMAND CONSOLE"));
});

test("account-manager continuations accept a verified alternate sender identity", async () => {
 const c = setup();
 global.client.commands.set("manager", (await import("../scripts/cmds/manager.js")).default);
 global.client.replies.set("question", { commandName: "manager", author: "260970000001@s.whatsapp.net", step: "main_menu", targetNum: "260970000001" });
 await c.invoke("", { key: { fromMe: true }, message: { extendedTextMessage: { text: "!4", contextInfo: { stanzaId: "question" } } } });
 assert.equal(c.sent.length, 1); assert.ok(c.sent[0].text.includes("SESSION STATUS"));
 assert.ok(c.sent[0].text.includes("CONNECTED"));
});
