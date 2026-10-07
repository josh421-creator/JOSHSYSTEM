# Josh System

Josh's modular WhatsApp bot: games, quizzes, media tools, economy commands and group management. Maintained by **Josh / josh421-creator**.

Every command and interactive answer starts with **!**. Examples: `!help`, `!balance`, `!quiz`, `!chess`. Ordinary messages, mentions and emoji reactions do not activate commands. Reply to game/menu messages with `!1`, `!A`, `!e2 e4` or `!flag a1` as appropriate.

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
8. Send `!help` in a chat to check the connection.

No SESSION_ID, external session generator or original developer login server is needed. Cached credentials reconnect on restart. Keep terminal login codes and session files private.

## Permissions

| Role | Rights |
| --- | --- |
| 0 | Public commands |
| 1 | Account admins and account holder; owner always included |
| 2 | Actual WhatsApp group admins; requires a group |
| 3 | Owner only, in both private chats and groups |

Only the owner can grant/revoke bot admins:
- `!admin add @user` / `!addadmin @user`
- `!admin remove @user` / `!deladmin @user`
- `!admin list`

Bot admins do not gain owner rights. `!eval`, `!shell`, `!cmd`, `!manager`, settings and admin-list changes are owner-only. Group promotion, removal and other moderation additionally need WhatsApp to make the bot account a group admin.

Use `!settings adminonly on` to restrict public commands, or `!settings adminonly off` to allow them. The prefix is fixed to ! for all accounts. `!manager` manages child accounts; reply `!1` etc.

## Hosting and updates

See [HOSTING.md](HOSTING.md). A continuously running Node.js host with persistent storage is required. Run one instance per session/data volume. The included file-based authentication is intended for a personal bot; a larger managed service would need a transactional authentication store.

The entry point is `index.js`; the runtime is `josh.js`. Settings, sessions, balances and game data persist on the volumes specified in `compose.yaml`.

Optional API commands need your own environment keys. Some third-party downloader and entertainment endpoints may change independently of this bot. Missing external keys do not prevent the core bot from starting.

## Validation

`npm test` checks command access, fixed-prefix handling and interactive replies. A real WhatsApp login and live external services must be tested after deployment.

## Attribution

This is a maintained adaptation of supplied code. Original credits and licensing context are retained in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); bot branding and sticker metadata use Josh System / Josh.
