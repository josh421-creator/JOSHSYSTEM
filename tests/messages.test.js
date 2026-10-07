import test, { before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import db from "../utils/data.js";
import messageHandler from "../handler/messagehandler.js";
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "josh-test-"));
before(async () => { process.env.SQLITE_PATH=path.join(testDir,"data.sqlite"); await db.initSQLite(); });
after(async () => { await db.close(); fs.rmSync(testDir,{recursive:true,force:true}); });
function setup() {
 let runs=0;const sent=[];
 const sock={user:{id:"260970000001:2@s.whatsapp.net",lid:"10001:2@lid"},sendMessage:async(jid,data)=>{sent.push(data);return {key:{id:"out"}}}};
 global.client={config:{private:false,admins:[],whitelist:{status:false,ids:[]}},mainNumber:"260970000001",activeSockets:new Map([["260970000001",sock]]),accountSettings:{"260970000001":{prefix:"*"}},pausedAccounts:new Set(),commands:new Map([["ping",{config:{name:"ping",role:0},onRun:()=>{runs++}}]]),aliases:new Map(),cooldowns:new Map(),replies:new Map(),reactions:new Map()};
 db.isUserBanned=async()=>false;db.isGroupBanned=async()=>false;
 const invoke=(text,context={})=>messageHandler({sock,log:{error:()=>{}},event:{key:{id:"in",remoteJid:"30003@lid",...context.key},message:context.message||{conversation:text},pushName:"Guest"}});
 return {invoke,sent,runs:()=>runs};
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
