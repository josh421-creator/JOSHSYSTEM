import { roleName } from "../../utils/access.js";
import { panel } from "../../utils/menu.js";
export default {
 config:{name:"whoami",category:"general",usage:"whoami",description:"Show your current access level"},
 onRun:context=>context.message.reply(panel("Operator identity",["LEVEL   "+roleName(context).toUpperCase(),"SCOPE   Enabled chats only","POLICY  Owner → Admin → Moderator → Trusted → User"]))
};
