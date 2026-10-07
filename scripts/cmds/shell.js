import { spawn } from "node:child_process";
import { panel } from "../../utils/menu.js";

export default {
 config: { name: "shell", description: "Execute a shell command in the owner runtime", usage: "!shell <command>", role: 3, cooldown: 5, category: "owner" },
 async onRun({ message, args }) {
  const input = args.join(" ");
  if (!input) return message.send(panel("Shell / Console", ["ACCESS   OWNER", "Usage: !shell <command>"]));
  const send = (title, output) => message.send(panel("Shell / " + title, ["```", String(output), "```"], "Josh System · Owner runtime"));
  const runner = spawn(input, { shell: true });
  runner.stdout.on("data", data => send("Output", data));
  runner.stderr.on("data", data => send("Error", data));
  runner.on("error", error => send("Error", error.message));
  runner.on("close", code => { if (code !== 0) send("Exit status", `Command exited with code ${code}`); });
 }
};
