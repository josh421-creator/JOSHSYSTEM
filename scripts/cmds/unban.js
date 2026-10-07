import { changeBan } from "./ban.js";
export default {
 config:{name:"unban",access:"moderator",category:"control",usage:"unban <number|@number> [or reply]",description:"Restore a lower-level user's bot access"},
 onRun: context => changeBan(context,false)
};
