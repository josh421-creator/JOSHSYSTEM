import { changeBan } from "./ban.js";
export default {
 config:{name:"user",access:"moderator",category:"control",usage:"user <number> ban|unban",description:"Manage access by number"},
 onRun:context=>{const action=context.args[1];if(!["ban","-b","unban","-un"].includes(action))return context.message.reply("Use !user 260XXXXXXXXX ban or unban.");return changeBan(context,["ban","-b"].includes(action),context.args[0]);}
};
