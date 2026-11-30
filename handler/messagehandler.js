import commandHandler from "./commandHandler.js";
import handleOnReply from "./handleOnReply.js";
import handleOnChat from "./handleonChat.js";
import { handleDatabase, setgroupBanned, setuserBanned } from "./handleDatabase.js";
import db, { getGroupData, getTable, getUserData, saveTable, dataCache } from "../utils/data.js";
import { authorize, isAccountAdmin, normalizeId, senderIds, identityJids, expandIdentity, rank, groupAdmin } from "../utils/access.js";
import { chatEnabled, banned, levels, policy, savePolicy } from "../utils/policy.js";
import { injectTarget, resolveTarget, targetContext } from "../utils/targets.js";

function validReply(name, input, data) {
 if(name==="manager"){
  if(data.step==="main_menu")return /^[1-6]$/.test(input);
  if(data.step==="confirm_logout")return /^(yes|no)$/i.test(input);
  return /^\d{8,15}$/.test(input);
 }
 if(name==="quiz")return /^[a-e]$/i.test(input);
 if(name==="ytb")return /^\d+$/.test(input)&&Number(input)>0&&Number(input)<=(data.videos?.length||5);
 if(name==="minesweeper")return /^(flag\s+)?[a-i][1-9]$|^resign$/i.test(input);
 if(name==="chess")return /^resign$|^(?:[a-h][1-8]\s*[a-h][1-8](?:\s*[qrbn])?|O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)$/i.test(input);
 if(name==="checkers")return /^resign$|^[a-h][1-8]\s+[a-h][1-8]$/i.test(input);
 return true;
}
function trackSent(sock){
 if(sock.__joshTracked||typeof sock.sendMessage!=="function")return;
 sock.__joshTracked=true;
 const original=sock.sendMessage.bind(sock);
 sock.sendMessage=async(...parts)=>{
  const result=await original(...parts);
  const id=result?.key?.id;
  if(id){
   const sent=global.client.botSent||=new Set();
   sent.add(id);
   if(sent.size>3000)sent.delete(sent.values().next().value);
  }
  return result;
 };
}
export default async function messageHandler({ font, sock, event, log, proto }) {
 const threadID=event.key.remoteJid;
 if(!threadID||threadID==="status@broadcast")return;
 const msg=event.message?.ephemeralMessage?.message||event.message?.viewOnceMessage?.message||event.message;
 if(!msg)return;
 const revoked=msg.protocolMessage?.type===0?msg.protocolMessage.key:null;
 const text=msg.conversation||msg.extendedTextMessage?.text||msg.imageMessage?.caption||msg.videoMessage?.caption||msg.documentMessage?.caption||msg.documentWithCaptionMessage?.message?.documentMessage?.caption||"";
 trackSent(sock);
 const isCommandText=text.startsWith("!");
 const hasMedia=Boolean(msg.imageMessage||msg.documentMessage||msg.audioMessage||msg.videoMessage||msg.stickerMessage||msg.documentWithCaptionMessage);
 if(!isCommandText&&!revoked){
  if(!text&&!hasMedia)return;
  if(threadID.endsWith("@newsletter")||threadID.endsWith("@broadcast"))return;
  const sentIds=global.client.botSent;
  if(event.key.fromMe&&(sentIds?.has(event.key.id)||String(event.key.id||"").startsWith("3EB0")))return;
 }
 const input=isCommandText?text.slice(1).trim():"";
 if(isCommandText&&!input)return;
 const [name,...args]=input.split(/\s+/),commandName=name.toLowerCase();
 const stanzaId=msg.extendedTextMessage?.contextInfo?.stanzaId;
 const pending=stanzaId&&global.client.replies.get(stanzaId);
 const command=isCommandText?(global.client.commands.get(commandName)||global.client.aliases.get(commandName)):undefined;
 if(isCommandText&&!command&&!pending?.commandName)return;
 const myNumber=normalizeId(sock.user.id);
 const senderID=event.key.fromMe?(sock.user.lid?normalizeId(sock.user.lid)+"@lid":myNumber+"@s.whatsapp.net"):(event.key.participant||threadID);
 const account=global.client.accountSettings[myNumber]||{};
 const admins=myNumber===global.client.mainNumber?global.client.config.admins:(account.admins||[]);
 const message={
  send:form=>sock.sendMessage(threadID,{text:form}),
  reply:form=>sock.sendMessage(threadID,{text:form},{quoted:event}),
  edit:(form,data)=>sock.sendMessage(threadID,{text:form,edit:data.key}),
  react:(emoji,data)=>sock.sendMessage(threadID,{react:{text:emoji,key:data.key}}),
  unsend:data=>sock.sendMessage(threadID,{delete:data.key})
 };
 let context={sock,event:{...event,message:msg},threadID,senderID,message,font,proto,admins,prefix:"!",log,
  dataCache,saveTable,getTable,getUserData,getGroupData,setgroupBanned,setuserBanned,setUserBanned:setuserBanned,
  bot:{user:(id,action)=>sock.updateBlockStatus(id,action),leave:id=>sock.groupLeave(id)}};
 try{
  context.identityJids=await expandIdentity(sock,identityJids(context));
  if(!threadID.endsWith("@g.us")) {
   const chatJids=await expandIdentity(sock,[threadID,event.key.remoteJidAlt]);
   context.chatJid=chatJids.find(id=>id.endsWith("@s.whatsapp.net"))||chatJids[0];
  }
  const guardedBan = async (raw, flag = true) => {
   const target = await resolveTarget(context,raw), subject = rank(targetContext(context,target));
   if(subject===levels.owner || rank(context)<=subject)throw new Error("You can manage only users below your access level.");
   const ids=new Set(policy().banned);
   for(const id of target.aliases)flag?ids.add(id):ids.delete(id);
   policy().banned=[...ids];savePolicy();
   for(const id of target.aliases)await setuserBanned(id,flag);
  };
  context.setuserBanned=guardedBan;
  context.setUserBanned=guardedBan;
  if(rank(context)<levels.owner&&(banned(context)|| (await Promise.all(context.identityJids.map(id=>db.isUserBanned(id)))).some(Boolean)))return;
  const active=chatEnabled(context);
  const isEnable=command?.config.chatControl&&command.config.name==="on";
  if(!active&&!isEnable)return;
  const msgCache=(global.client.msgCache||=new Map());
  if(revoked?.id){
   const saved=msgCache.get(`${myNumber}|${threadID}|${revoked.id}`);
   if(saved){
    const who=saved.pushName||normalizeId(saved.sender)||"Someone";
    const body=saved.text?saved.text:(saved.mediaType?`[${saved.mediaType}]`:"[message]");
    await sock.sendMessage(threadID,{text:`🗑️ *Deleted Message Recovered*\n👤 *From:* ${who}\n💬 *Content:* ${body}`});
   }
   return;
  }
  if(!event.key.fromMe&&event.key.id&&(text||hasMedia)){
   const mediaType=msg.imageMessage?"Photo":msg.videoMessage?"Video":msg.audioMessage?"Voice note":msg.documentMessage||msg.documentWithCaptionMessage?"Document":msg.stickerMessage?"Sticker":"";
   msgCache.set(`${myNumber}|${threadID}|${event.key.id}`,{text:text.slice(0,1500),mediaType,sender:senderID,pushName:event.pushName||"",ts:Date.now()});
   if(msgCache.size>800)msgCache.delete(msgCache.keys().next().value);
  }
  if(command?.config.chatControl){
   if(!await authorize(command,context))return;
   return commandHandler({...context,commandName:command.config.name,args});
  }
  const admin=isAccountAdmin(context);
  if(global.client.config.private&&!admin)return;
  if(global.client.config.whitelist.status&&!admin&&
   !global.client.config.whitelist.ids.some(id=>senderIds(context).has(normalizeId(id))))return;
  if(await db.isGroupBanned(threadID)&&command?.config.name!=="on")return;
  if(!isCommandText){
   await handleOnChat({...context,args:text});
   return;
  }
  if(pending?.commandName&&!command){
   const callback=global.client.commands.get(pending.commandName.toLowerCase());
   if(!callback||!await authorize(callback,context))return;
   if(global.client.pausedAccounts.has(myNumber)&&pending.commandName!=="manager")return;
   if(pending.owner&&pending.owner!==myNumber)return;
   if(pending.threadID&&pending.threadID!==threadID)return;
   if(pending.author&&!senderIds(context).has(normalizeId(pending.author)))return;
   if(pending.senderID&&!senderIds(context).has(normalizeId(pending.senderID)))return;
   if(!validReply(pending.commandName,input,pending))return;
   await handleOnReply({...context,args:input});
   return;
  }
  if(!command||!await authorize(command,context))return;
  if(global.client.pausedAccounts.has(myNumber)&&!["manager","off"].includes(command.config.name))return;
  const targetArguments={kick:0,promote:0,demote:0,profile:0,gift:0,block:0,warn:0,transfer:1};
  if(Object.hasOwn(targetArguments,command.config.name))context=await injectTarget({...context,args},targetArguments[command.config.name]);
  if(["kick","promote","demote","block","warn"].includes(command.config.name)) {
   const info=context.event.message?.extendedTextMessage?.contextInfo;
   if(context.target || info?.participant || info?.mentionedJid?.[0]) {
    const target=context.target || await resolveTarget(context);
    const subject=rank(targetContext(context,target));
    const actor=Math.max(rank(context),command.config.role===2 && await groupAdmin(context)?levels.moderator:0);
    if(subject===levels.owner || actor<=subject)return;
   }
  }
  await handleDatabase(context);
  const existing=new Set(global.client.replies.keys());
  await commandHandler({...context,commandName:command.config.name,args});
  for(const [id,data]of global.client.replies)if(!existing.has(id)){data.owner=myNumber;data.threadID=threadID;}
  await handleOnChat({...context,args:text});
 }catch(error){
  log.error(`Command failed: ${error.message}`);
  if(command&&chatEnabled(context)&&await authorize(command,context))await message.reply(`Josh System: ${error.message}`);
 }
}
