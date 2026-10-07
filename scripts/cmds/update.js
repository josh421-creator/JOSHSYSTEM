export default {
 config: { name: "update", description: "Show deployment update instructions", role: 3, category: "owner", maintainer: "Josh" },
 onRun: ({ message }) => message.reply("Update Josh System on its host: back up persistent data, run git pull --ff-only in your JOSHSYSTEM folder, then docker compose up -d --build. Updates come from your JOSHSYSTEM repository.")
};
