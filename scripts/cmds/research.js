import { askText, deepResearch } from "../../utils/ai.js";
import { panel } from "../../utils/menu.js";

export default {
 config: {
  name: "research",
  aliases: ["search", "google", "deepsearch"],
  description: "🔍 Multi-source web & Google deep research with synthesized brief and citations",
  usage: "!research <topic or question>",
  role: 0,
  cooldown: 5,
  category: "ai"
 },
 async onRun({ message, args, sock, event }) {
  const query = args.join(" ").trim();
  if (!query) {
   return message.reply(panel("🔍 Deep Research", [
    "Usage: !research <topic or question>",
    "",
    "Searches Google/DuckDuckGo/Wikipedia, reads the top pages, and synthesizes a concise brief with sources."
   ], "Josh System · Research"));
  }

  await sock.sendMessage(event.key.remoteJid, { react: { text: "🔍", key: event.key } });
  try {
   const raw = await deepResearch(query);
   const brief = await askText({
    system: "You are a sharp research analyst. Synthesize the search results and page contents into a clear, accurate WhatsApp-formatted answer (*bold* headings, bullet points, and the exact source URLs used). Never invent facts not in the sources.",
    user: `Question: ${query}\n\nSources:\n${raw}`,
    maxTokens: 1200,
    temperature: 0.3
   });
   await message.reply(brief);
   await sock.sendMessage(event.key.remoteJid, { react: { text: "✅", key: event.key } });
  } catch (error) {
   await message.reply(panel("🔍 Research / Error", [String(error.message).slice(0, 250)], "Josh System · Research"));
   await sock.sendMessage(event.key.remoteJid, { react: { text: "❌", key: event.key } });
  }
 }
};
