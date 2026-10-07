import { setRole } from "./role.js";
import { policy } from "../../utils/policy.js";
import { panel } from "../../utils/menu.js";
export default {
 config:{name:"admin",role:3,category:"control",usage:"admin add <number> | admin remove <number> | admin list",description:"Manage delegated administrators"},
 onRun: context => {
  if(context.args[0]==="list")return context.message.reply(panel("Administrators",Object.entries(policy().users).filter(([,r])=>r==="admin").map(([id])=>id.split("@")[0])));
  if(!["add","remove"].includes(context.args[0]))return context.message.reply(panel("Admin syntax",["!admin add 260XXXXXXXXX","!admin remove 260XXXXXXXXX","!admin list"]));
  return setRole(context,context.args[1],context.args[0]==="add"?"admin":"user");
 }
};
