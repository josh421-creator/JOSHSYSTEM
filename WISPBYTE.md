# Deploying Josh System on Wispbyte

## Runtime and startup

1. Create a Node.js server in Wispbyte and select Node.js 22 or newer. The repository declares `node >=22.0.0` in `package.json`.
2. Upload the repository files, including `package.json` and `package-lock.json`.
3. Set the Startup command to `npm start`. That runs `index.js`, which starts and supervises `josh.js`.
4. Let the Node package manager install the dependencies from `package.json`. If you need to add packages, use the Startup panel or update the repository's package manifest.
5. Start the server from Console and follow the pairing instructions in its logs.

Wispbyte's Startup panel lets you choose the Docker runtime, set the startup command, add packages, and enter environment variables. See the [Startup Settings guide](https://wispbyte.com/kb/startup-settings) and [Getting Started](https://wispbyte.com/kb/getting-started).

## Set secrets in Wispbyte

Add these values in Startup → environment variables, or use a private `.env` file on the server:

- `GROQ_API_KEY`: required for Groq-powered AI features.
- `OWNER_NUMBER`: the owner's WhatsApp number, with country code.
- `PAIRING_NUMBER`: the number to pair when the bot asks for pairing.
- Other optional settings from `.env.example`, as needed.
- `SEC_ALLOWED_TARGETS`: comma-separated domains or IPs you own or are authorized to assess before using active `!sec headers`, `!sec ssl`, or `!sec ports` checks. Port checks also allow `localhost`/loopback. Hostnames resolving to private addresses are rejected; for a private lab, allowlist its IP address directly.

Never commit a real `.env` file or paste API keys into chat, logs, or public issues. The repository's `.gitignore` excludes `.env`. The bot does not include a shared Groq key; you need your own key and are subject to Groq's current quota and terms.

## Keeping memory and usage bounded

Chat history and saved facts have fixed caps. Groq inference uses a shared limit of two active requests with up to four waiting across text, transcription, and voice generation; excess requests receive a busy error. Interactive AI work uses at most two concurrent turns, retains at most eight active or queued turns globally, and accepts at most three turns per chat. Background goals share the same queue and concurrency slots, with at most two active; a run allows up to 64 model/tool rounds. A goal is marked complete only when Near calls its completion tool with a result and evidence from tool outputs. If it reaches the limit or stops without that completion signal, its checkpoint is saved as interrupted and can be resumed with `!chat resume <goal-id>`. The queue returns a busy response when full. Persisted reminders/automations are capped at 20. Owner-only server tools stay inside the project root, skip symlinks, cap code searches and file reads, and require confirmation before non-read-only shell commands run. These caps keep bursts of messages from creating unlimited queues on a small server.

Wispbyte's free account guidance currently says to sign in to the client panel at least once every two weeks to keep a free server running; check its current [Getting Started guide](https://wispbyte.com/kb/getting-started) for any policy changes.

## Recovering goals after a restart

Background goal checkpoints are stored locally in `cache/chat_goals.json` (up to 20 recent goals). Keep the `cache/` directory on persistent server storage and include it in backups if you want checkpoints to survive a rebuild or data reset. After the bot reconnects, use `!chat tasks` to find interrupted goals or recent completions, `!chat resume <goal-id>` to continue an interrupted goal, and `!chat result <goal-id>` to retrieve a completed result and its evidence. Resuming is explicit because a restart can happen after an action completed but before its checkpoint was written; the agent is instructed to inspect the current state before continuing.

## IP lookup privacy

`!sec ip` uses the open-source ip2region JavaScript binding and a local IPv4 or IPv6 database. On first lookup for an address family, the bot downloads the corresponding database into `cache/ip2region/` from a pinned upstream commit and verifies its Git blob hash before saving it. The IPv4 file is about 11 MB and IPv6 file about 37 MB; downloads happen only for the family queried. The binding's vector-index cache uses about 512 KiB per family, while the larger data file stays on disk. Keep `cache/` on persistent storage to avoid downloading again after restart. The database is updated irregularly, so results may be stale. Region estimates are approximate and cannot locate a phone or household. The upstream binding and database are available under Apache-2.0 or MIT.


## Media downloads

Media downloads use the open-source [yt-dlp](https://github.com/yt-dlp/yt-dlp) client locally and contact the selected source platform directly. No media-conversion API key is required. On first use, the bot reads the official GitHub release metadata, downloads the matching client into `cache/bin/`, and verifies GitHub's published SHA-256 digest before installing it. Keep `cache/` on persistent storage to avoid downloading it again after a rebuild. Media URLs must use HTTP(S) and resolve to public IP addresses. Optional `YTDLP_COOKIES` and `YTDLP_PROXY` settings are only needed for sources that block the server or require login. Avoid sharing private cookies.

## Code execution and privacy

`!run` sends source code and stdin to the public Wandbox compiler service. It requires no paid compiler API key, but code is sent outside your server. The runner allows one active compile and three waiting; excess requests receive a busy response, and simultaneous compiler-list refreshes share one request. Do not submit private source, passwords, API keys, or personal data. The available languages are the compilers Wandbox lists at runtime; the bot does not bundle an interpreter/compiler for every language.
