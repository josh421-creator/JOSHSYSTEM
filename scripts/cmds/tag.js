import { resolveTarget } from "../../utils/targets.js";
export default {
 config:{name:"tag",access:"trusted",category:"utility",usage:"tag <number> [message]",description:"Address a user by number in the current chat"},
 async onRun(context){const target=await resolveTarget(context,context.args[0]);return context.sock.sendMessage(context.threadID,{text:"@"+target.jid.split("@")[0]+" "+context.args.slice(1).join(" "),mentions:[target.jid]},{quoted:context.event});}
};
