import { setRole } from "./role.js";
export default { config:{name:"deladmin",role:3,category:"control",usage:"deladmin <number|@number>",description:"Revoke delegated administrator access"},onRun:context=>setRole(context,context.args[0],"user") };
