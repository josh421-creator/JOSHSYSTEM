import test from "node:test";
import assert from "node:assert/strict";
import { authorize } from "../utils/access.js";
import handler from "../handler/commandHandler.js";
function setup() {
 const sock = { user: { id: "260970000001:2@s.whatsapp.net", lid: "10001:2@lid" },
  groupMetadata: async () => ({ participants: [{ id: "20002@lid", phoneNumber: "260970000002@s.whatsapp.net", admin: "admin" }, { id: "30003@lid" }] }) };
 global.client = { config: { OWNER_NUMBER: "" }, mainNumber: "260970000001", activeSockets: new Map([["260970000001", sock]]), commands: new Map(), aliases: new Map(), cooldowns: new Map() };
 return { sock, event: { key: { fromMe: false } }, senderID: "30003@lid", threadID: "30003@lid", admins: ["20002"] };
}
test("owner commands reject an unrelated sender in a DM and group", async () => {
 const c=setup(), cmd={config:{role:3}};
 assert.equal(await authorize(cmd,c),false);
 c.threadID="abc@g.us";assert.equal(await authorize(cmd,c),false);
});
test("main linked account is owner via phone, LID and fromMe", async () => {
 const c=setup(), cmd={config:{role:3}};
 for (const id of ["260970000001@s.whatsapp.net","10001@lid"]) {c.senderID=id;assert.equal(await authorize(cmd,c),true);}
 c.senderID="other@lid";c.event.key.fromMe=true;assert.equal(await authorize(cmd,c),true);
});
test("child account holder is account admin but does not inherit owner", async () => {
 const c=setup();c.sock={...c.sock,user:{id:"260970000009:2@s.whatsapp.net",lid:"90009@lid"}};
 c.event.key.fromMe=true;
 assert.equal(await authorize({config:{role:1}},c),true);
 assert.equal(await authorize({config:{role:3}},c),false);
});
test("delegated admin cannot run owner commands",async()=>{
 const c=setup();c.senderID="20002@lid";
 assert.equal(await authorize({config:{role:1}},c),true);
 assert.equal(await authorize({config:{role:3}},c),false);
});
test("separate explicit owner can resolve via alternate phone JID",async()=>{
 const c=setup();global.client.config.OWNER_NUMBER="260970000005";
 c.event.key.remoteJidAlt="260970000005@s.whatsapp.net";
 assert.equal(await authorize({config:{role:3}},c),true);
 c.event.key.remoteJidAlt=undefined;c.senderID="10001@lid";
 assert.equal(await authorize({config:{role:3}},c),false);
});
test("group-admin commands require group and a real nonempty admin flag",async()=>{
 const c=setup(),cmd={config:{role:2}};
 assert.equal(await authorize(cmd,c),false);
 c.threadID="group@g.us";assert.equal(await authorize(cmd,c),false);
 c.senderID="20002@lid";assert.equal(await authorize(cmd,c),true);
});
test("denied commands do not run or consume cooldown",async()=>{
 const c=setup();let runs=0,replies=0;
 global.client.commands.set("danger",{config:{role:3,name:"danger",cooldown:5},onRun:()=>runs++});
 await handler({...c,commandName:"danger",message:{reply:()=>replies++}});
 assert.equal(runs,0);assert.equal(replies,1);assert.equal(global.client.cooldowns.size,0);
});
