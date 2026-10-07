import { setRole } from "./role.js";
export default { config:{name:"addadmin",role:3,category:"control",usage:"addadmin <number|@number>",description:"Delegate administrator access"},onRun:context=>setRole(context,context.args[0],"admin") };
