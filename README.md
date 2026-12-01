# JOSH SYSTEM

**Josh System** is a modular WhatsApp assistant maintained by **Josh / josh421-creator**. It brings group management, games, study tools, media features and a virtual points economy into private conversations and group chats.

## What it does

- **Group management:** moderation, warnings, member controls, polls and group information. Group admins can opt into transparent deleted-message recovery with `!antidelete on`; `!restoredeleted` re-sends up to the latest 10 cached deletions.
- **Games and learning:** chess, checkers, Minesweeper, spelling challenges, subject quizzes, C++ practice and a Groq-powered beginner tutor with SVG diagrams (`!tutor`).
- **Media and creativity:** stickers, Groq-generated SVG illustrations rendered locally, lyrics, logo effects and supported media downloads.
- **Virtual economy:** balances, daily rewards, jobs, transfers, inventories, a shop, auctions and rankings.
- **Near AGI (`!chat`):** Groq-powered AI assistant with bounded, cancellable background goals (`!chat goal`, `!chat goals`, `!chat cancel <ID>`), multi-step planning, persistent memory, Troy voice-note explanations (`!say` / chat), web & deep research (`!research`), code/project zip builder, server terminal & file tools, and n8n-style automations (`!n8n`, `POST /webhook/:id`).
- **Security & Diagnostics (`!sec`):** Authorized HTTP header audit, DNS/TLS inspection, port checks, hashing, and the 2026 Ethical Hacking Roadmap.
- **Utilities:** translation, website monitoring, runtime statistics, full server terminal (`!shell`), backups (`!backup`), deploys (`!deploy`), and code execution tools (`!eval`, `!run` through the listed Wandbox compilers).
- **Account management:** linked-account controls, access roles and owner-only configuration.

AI features use Groq and require your own `GROQ_API_KEY` in `.env`; the repository does not contain shared API keys. `!run` submits code to Wandbox’s public compiler service, so do not send private source code, passwords or API keys. Service availability and supported languages depend on the provider.

Group deleted-message recovery is off by default and requires a group admin to enable it. When on, the bot announces the setting in the group, caches new message text and eligible media in RAM, and may re-send deleted content automatically. It retains at most 10 deleted messages per group and connected bot account for up to 24 hours; incoming-message cache expires after 15 minutes. Media items are limited to 2 MB each and 16 MB total across the bot. Turning it off clears that group's cached content. Media that cannot be downloaded or exceeds the limit is not retained.

## Cost and data sharing

Groq is the only hosted AI inference provider in the bot, including quiz generation, translation, voice pronunciation and illustration prompts. Groq may offer free usage, but its quotas and limits can change; you need your own key, and this project cannot promise unlimited or permanently free inference. Optional Google Search and Serper keys are not required for the fallback research flow. Phone lookup now uses local prefix estimates and does not call a paid validation API. Generated illustrations use Groq text generation to produce SVG, then render locally with the open-source Sharp library. Other non-AI features may contact their named services: `!run` sends code to Wandbox, `!imgbb` uploads media to ImgBB when configured, translation uses Google Translate, and IP lookup uses ip-api.com. Review each provider’s current terms before use, and do not send private code or personal information to public services.

## Quiet command handling

Commands use the **!** prefix. Ordinary messages, unknown commands and unauthorized requests receive no bot reply. Chats stay disabled until an authorized operator enables them. The bot displays only the commands the current user is allowed to access.

## Access hierarchy

**Owner → Admin → Moderator → Trusted → User**

The owner assigns access levels and command requirements. Authorized moderators can suspend or restore lower-ranking users by phone number. Group actions require the appropriate WhatsApp group permissions.

## Identity and interface

Josh System uses a consistent operator-console design across its main menu, startup output, runtime statistics, account controls and feature menus. Bot branding and sticker metadata use **Josh System / Josh**.

Built with **Node.js** and **Baileys** for WhatsApp Web connectivity. Josh's original contributions are covered by the [ISC license](LICENSE); dependencies retain their own licenses.
