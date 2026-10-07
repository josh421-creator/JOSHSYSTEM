# Josh System

Josh's modular WhatsApp bot: games, quizzes, media tools, economy commands and group management. Maintained by **Josh / josh421-creator**.

Chats start disabled. Enable each wanted chat as an authorized operator with **!on**. Unknown commands and unauthorized inputs stay silent.

Every command and interactive answer starts with **!**. Examples: `!start`, `!help`, `!stats`, `!balance`, `!quiz`, `!chess`. Ordinary messages, mentions and emoji reactions do not activate commands. Reply to game/menu messages with `!1`, `!A`, `!e2 e4` or `!flag a1` as appropriate.

## Connect locally

Use Node.js 22 or later. Docker is the easiest route on Windows if native SQLite/Sharp dependencies cannot install.

1. Clone this private repo while signed into your GitHub account:
   `git clone https://github.com/josh421-creator/JOSHSYSTEM.git`
2. Open its folder: `cd JOSHSYSTEM`
3. Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`).
4. Set `PAIRING_NUMBER` to the WhatsApp account you want to link: country code + digits, without +. Leave it blank to use a QR.
5. If you link a separate bot number, set `OWNER_NUMBER` to your personal number. Otherwise leave it blank: the main linked account owns the bot.
6. Run `npm ci`, then `npm start`.
7. Open WhatsApp → Linked devices → Link a device → Link with phone number instead. Enter the code printed in your private terminal. For QR mode, scan the terminal QR.
8. As the owner, send `!on` in the intended chat, then `!help`.

No SESSION_ID, external session generator or original developer login server is needed. Cached credentials reconnect on restart. Keep terminal login codes and session files private.

## Access control

**Owner → Admin → Moderator → Trusted → User.** Only the owner assigns roles and adjusts command requirements. Chats remain silent until !on. Bans apply across chats and accounts, and delegated operators cannot manage peers or higher ranks. Menus show only permitted commands.

- !role 260XXXXXXXXX trusted / moderator / admin / user
- !access command quiz trusted
- !ban 260XXXXXXXXX / !unban 260XXXXXXXXX
- !profile @260XXXXXXXXX works from private chats.
- !on / !off controls the current chat.

See [ACCESS.md](ACCESS.md) for the complete hierarchy, number-target syntax, and upgrade behavior. Group-only actions require a group and appropriate WhatsApp permissions. Owner-only execution/installation and policy commands remain protected.

## Hosting and updates

Start with [FREE_HOSTING.md](FREE_HOSTING.md) for a zero-budget deployment. See [HOSTING.md](HOSTING.md) for Docker deployment and [HOSTING_OPTIONS.md](HOSTING_OPTIONS.md) for paid provider setup. A continuously running Node.js host with persistent storage is required. Run one instance per session/data volume. The included file-based authentication is intended for a personal bot; a larger managed service would need a transactional authentication store.

The entry point is `index.js`; the runtime is `josh.js`. Settings, sessions, balances and game data persist on the volumes specified in `compose.yaml`.

Optional API commands need your own environment keys. Some third-party downloader and entertainment endpoints may change independently of this bot. Missing external keys do not prevent the core bot from starting.

## Validation

`npm test` checks command access, fixed-prefix handling and interactive replies. A real WhatsApp login and live external services must be tested after deployment.

## Branding

Bot menus, startup output and sticker metadata use Josh System / Josh. Dependency licenses remain with their respective packages.

The operator console is available through `!start`, `!menu` or `!help`. Runtime telemetry uses `!stats`, `!status` or `!ping`. See [MENUS.md](MENUS.md) for the updated menu entry points. For a zero-budget deployment, start with [FREE_HOSTING.md](FREE_HOSTING.md).
