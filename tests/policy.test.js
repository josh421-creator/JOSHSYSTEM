import test, {before,after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {freshPolicy,levels,loadPolicy,savePolicy} from "../utils/policy.js";
import {rank,authorize,minimumLevel,expandIdentity} from "../utils/access.js";
import {resolveTarget} from "../utils/targets.js";
import {changeBan} from "../scripts/cmds/ban.js";
import {setRole} from "../scripts/cmds/role.js";
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"josh-policy-"));
before(()=>{process.env.JOSH_POLICY_PATH=path.join(dir,"policy.json")});
after(()=>fs.rmSync(dir,{recursive:true,force:true}));
function setup(){
 const replies=[];
 const sock={user:{id:"260970000001@s.whatsapp.net",lid:"10001@lid"},
  onWhatsApp:async number=>[{exists:true,jid:number+"@s.whatsapp.net"}],
  signalRepository:{lidMapping:{getLIDForPN:async()=>undefined,getPNForLID:async()=>undefined}}};
 global.client={config:{admins:[]},mainNumber:"260970000001",activeSockets:new Map([["260970000001",sock]]),policy:freshPolicy()};
 return {sock,event:{key:{fromMe:false},message:{}},senderID:"30003@lid",identityJids:["30003@lid"],threadID:"30003@lid",admins:[],message:{reply:text=>replies.push(text)},setuserBanned:async()=>{},args:[]};
}
test("trusted access unlocks elevated commands without admin rights",async()=>{
 const c=setup();global.client.policy.users["30003@lid"]="trusted";
 assert.equal(rank(c),levels.trusted);
 assert.equal(await authorize({config:{name:"tag",access:"trusted"}},c),true);
 assert.equal(await authorize({config:{name:"ban",access:"moderator"}},c),false);
});
test("per-command requirements can raise, but cannot lower owner-only safety",async()=>{
 const c=setup();global.client.policy.users["30003@lid"]="admin";
 global.client.policy.commandLevels.shell="user";
 assert.equal(minimumLevel({config:{name:"shell",role:3}}),levels.owner);
 assert.equal(await authorize({config:{name:"shell",role:3}},c),false);
 global.client.policy.commandLevels.quiz="trusted";
 global.client.policy.users["30003@lid"]="user";
 assert.equal(await authorize({config:{name:"quiz",role:0}},c),false);
});
test("moderators cannot ban peers, administrators or owner",async()=>{
 const c=setup();global.client.policy.users["30003@lid"]="moderator";
 for(const level of ["moderator","admin"]){
  global.client.policy.users["260970000007@s.whatsapp.net"]=level;
  await assert.rejects(()=>changeBan(c,true,"260970000007"),/below/);
 }
 await assert.rejects(()=>changeBan(c,true,"260970000001"),/below/);
 assert.deepEqual(global.client.policy.banned,[]);
});
test("an administrator can suspend and restore a lower-level number",async()=>{
 const c=setup();global.client.policy.users["30003@lid"]="admin";
 await changeBan(c,true,"@260970000007");
 assert.ok(global.client.policy.banned.includes("260970000007@s.whatsapp.net"));
 await changeBan(c,false,"260970000007");assert.deepEqual(global.client.policy.banned,[]);
});
test("roles persist against phone and LID aliases",async()=>{
 const c=setup();c.senderID="10001@lid";c.identityJids=["10001@lid"];
 c.sock.signalRepository.lidMapping.getLIDForPN=async()=>"70007@lid";
 await setRole(c,"260970000007","trusted");
 assert.equal(global.client.policy.users["70007@lid"],"trusted");
 assert.equal(loadPolicy().users["260970000007@s.whatsapp.net"],"trusted");
});
test("roles and chat permissions survive a policy reload",()=>{
 const c=setup();global.client.policy.users["30003@lid"]="admin";global.client.policy.enabledChats=["session|chat"];savePolicy();
 assert.deepEqual(loadPolicy(),global.client.policy);
});
test("malformed or unregistered number targets are rejected",async()=>{
 const c=setup();await assert.rejects(()=>resolveTarget(c,"../owner"),/phone/);
 c.sock.onWhatsApp=async()=>[{exists:false}];
 await assert.rejects(()=>resolveTarget(c,"260970000007"),/not registered/);
});
test("phone roles resolve from cached WhatsApp LID mappings",async()=>{
 const c=setup();global.client.policy.users["260970000003@s.whatsapp.net"]="trusted";
 c.sock.signalRepository.lidMapping.getPNForLID=async()=>"260970000003@s.whatsapp.net";
 c.identityJids=await expandIdentity(c.sock,c.identityJids);assert.equal(rank(c),levels.trusted);
});

test("real mention metadata preserves a LID instead of treating it as a phone",async()=>{
 const c=setup();c.event.message={extendedTextMessage:{contextInfo:{mentionedJid:["123456789012345@lid"]}}};
 c.sock.onWhatsApp=async()=>{throw new Error("Should not query a LID as a phone")};
 const target=await resolveTarget(c,"@123456789012345");
 assert.equal(target.jid,"123456789012345@lid");
});
