# JOSH SYSTEM

**Josh System** is a modular WhatsApp assistant maintained by **Josh / josh421-creator**. It brings group management, games, study tools, media features and a virtual points economy into private conversations and group chats.

## What it does

- **Group management:** moderation, warnings, member controls, polls and group information.
- **Games and learning:** chess, checkers, Minesweeper, spelling challenges, subject quizzes, C++ practice and a Groq-powered beginner tutor with SVG diagrams (`!tutor`).
- **Media and creativity:** stickers, profile images, lyrics, logo effects and supported media downloads.
- **Virtual economy:** balances, daily rewards, jobs, transfers, inventories, a shop, auctions and rankings.
- **Near AGI (`!chat`):** Groq-powered AI assistant with multi-step autonomous planning, self-healing, persistent memory, Troy voice-note explanations (`!say` / chat), web & deep research (`!research`), code/project zip builder, server terminal & file tools, and n8n-style automations (`!n8n`, `POST /webhook/:id`).
- **Security & Diagnostics (`!sec`):** Authorized HTTP header audit, DNS/TLS inspection, port checks, hashing, and the 2026 Ethical Hacking Roadmap.
- **Utilities:** translation, website monitoring, runtime statistics, full server terminal (`!shell`), backups (`!backup`), deploys (`!deploy`), and code execution tools (`!eval`, `!run`).
- **Account management:** linked-account controls, access roles and owner-only configuration.

Some features use external services and may require personal API keys or depend on service availability.

## Quiet command handling

Commands use the **!** prefix. Ordinary messages, unknown commands and unauthorized requests receive no bot reply. Chats stay disabled until an authorized operator enables them. The bot displays only the commands the current user is allowed to access.

## Access hierarchy

**Owner → Admin → Moderator → Trusted → User**

The owner assigns access levels and command requirements. Authorized moderators can suspend or restore lower-ranking users by phone number. Group actions require the appropriate WhatsApp group permissions.

## Identity and interface

Josh System uses a consistent operator-console design across its main menu, startup output, runtime statistics, account controls and feature menus. Bot branding and sticker metadata use **Josh System / Josh**.

Built with **Node.js** and **Baileys** for WhatsApp Web connectivity. Josh's original contributions are covered by the [ISC license](LICENSE); dependencies retain their own licenses.
