import { authorize, roleName, minimumLevel } from "../../utils/access.js";
import { panel, clean } from "../../utils/menu.js";
import { levels } from "../../utils/policy.js";
export default {
 config:{name:"help",aliases:["h","commands","menu"],category:"general",description:"Open the command console or inspect a module",usage:"help [category|command]",cooldown:2,maintainer:"Josh"},
 async onRun(context){
  const visible=[];
  for(const command of global.client.commands.values())if(await authorize(command,context))visible.push(command);
  const selection=context.args[0]?.replace(/^!/,"").toLowerCase();
  const command=selection&&(global.client.commands.get(selection)||global.client.aliases.get(selection));
  if(command){
   if(!await authorize(command,context))return;
   const cfg=command.config,level=Object.keys(levels).find(x=>levels[x]===minimumLevel(command));
   const usage=(cfg.usage||cfg.name).replace(/^[!*.]/,"");
   return context.message.reply(panel("Module / "+cfg.name,[
    "ACCESS   "+level.toUpperCase()+(cfg.role===2?" · GROUP CONTEXT":""),
    "CATEGORY "+(cfg.category||"general").toUpperCase(),"",
    cfg.description||"Josh System module.","",
    "*Usage*","!"+usage,"",
    "COOLDOWN "+(cfg.cooldown??cfg.countDown??cfg.countdown??0)+" seconds"
   ],"Back: !help"));
  }
  const categories=[...new Set(visible.map(c=>(c.config.category||"general").toLowerCase()))].sort();
  if(selection&&!categories.includes(selection))return;
  if(selection){
   const rows=visible.filter(c=>(c.config.category||"general").toLowerCase()===selection).sort((a,b)=>a.config.name.localeCompare(b.config.name)).map(c=>"!"+c.config.name+" — "+clean(c.config.description||"Open module"));
   return context.message.reply(panel("Directory / "+selection,rows,"Inspect: !help <command> · Back: !help"));
  }
  const uptime=Math.floor((Date.now()-global.client.startTime)/60000);
  return context.message.reply(panel("Command console",[
   "OPERATOR "+clean(context.event.pushName||"User"),
   "ACCESS   "+roleName(context).toUpperCase(),
   "SESSION  ONLINE · "+(Number.isFinite(uptime)?uptime:0)+"m uptime",
   "SCOPE    This enabled chat","",
   "*Module directories*",
   ...categories.map(c=>{const count=visible.filter(v=>(v.config.category||"general").toLowerCase()===c).length;return "!help "+c+" · "+count+(count===1?" module":" modules");}),
   "","*Quick commands*","!help <command> · Syntax and requirements",
   "!whoami · Your access level","",
   "Only permitted modules are displayed."
  ],"Josh System · Private command console"));
 }
};
