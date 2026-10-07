# Host Josh System

Use a Linux VPS or another always-on Docker host with persistent volumes. The bot maintains a WhatsApp Web socket, so static hosting and short-lived serverless functions cannot run it continuously. This guide does not create a hosting account or buy a server.

## First deployment

Install Docker Engine + the Compose plugin using the official instructions for your host OS: https://docs.docker.com/engine/install/

On the server:
```bash
git clone https://github.com/josh421-creator/JOSHSYSTEM.git
cd JOSHSYSTEM
cp .env.example .env
nano .env
docker compose up -d --build
docker compose logs -f --tail=60 joshsystem
```

For the private repo, authenticate Git with your GitHub account or a read-only deploy key. Do not put access tokens in the clone URL.

In .env set:
```dotenv
PAIRING_NUMBER=YOUR_BOT_NUMBER_WITH_COUNTRY_CODE
OWNER_NUMBER=YOUR_PERSONAL_NUMBER_WITH_COUNTRY_CODE
```
If your own account is the bot account, leave OWNER_NUMBER blank. To scan QR instead, leave PAIRING_NUMBER blank.

On your phone: WhatsApp → Linked devices → Link a device → Link with phone number instead → enter the private terminal code. After the connection succeeds, send !on as the owner in the chosen chat, then !help. The code/QR is sensitive: do not share logs containing it.

The service automatically restarts and uses persistent Docker volumes. Keep one replica. Sessions, SQLite data, runtime settings and command caches have separate persistent mounts. On first deployment, the source's example admin list is empty.

## Check and stop
```bash
docker compose ps
curl http://127.0.0.1:7030/
docker compose logs --tail=60 joshsystem
docker compose stop
docker compose start
```
The health response's connected count must be at least 1 to confirm a connected WhatsApp session. A running HTTP process alone does not mean WhatsApp is connected.

## Update with a backup
Stop the bot before copying SQLite/session files:
```bash
docker compose stop
mkdir -p backups
docker compose run --rm --no-deps -v "$PWD/backups:/backup" joshsystem sh -c 'tar czf /backup/josh-data.tgz /app/cache /app/utils/data /app/scripts/cmds/cache /app/scripts/cmds/tmp'
git pull --ff-only
docker compose up -d --build
```
Save each backup under a dated name if you need several versions. The archive contains session credentials: keep it private. Do not use `docker compose down -v` during updates; that removes your persistent volumes.

!update gives these host instructions; it does not fetch executable code from another bot project. Container deployments should manage code through Git and rebuilds. !cmd changes inside a container are temporary across rebuilds; commit reviewed plugins to your repo to keep them.

## Re-link after logout
Stop the service. Back up first, then remove only the logged-out authentication folder, preserving settings and balances:
```bash
docker compose stop
docker compose run --rm --no-deps joshsystem sh -c 'rm -rf /app/cache/auth_info_baileys'
docker compose up -d
docker compose logs -f --tail=60 joshsystem
```

## Optional HTTP pairing
Prefer !manager for child accounts. HTTP pairing is disabled until API_TOKEN is set. If enabled, POST JSON with a number to /pair using `Authorization: Bearer YOUR_SECRET`. Docker publishes the endpoint only on 127.0.0.1. Keep it local or use an authenticated HTTPS proxy; never expose pairing codes through a public GET URL.

## External API keys
Set your own IMGBB_API_KEY, PASTEBIN_API_KEY, CEREBRAS_API_KEY and ALOC_ACCESS_TOKEN as needed. API-backed features also depend on their services being available. Rotate the formerly committed keys; deleting them from the latest source does not remove Git history.

This bot uses Baileys, a third-party WhatsApp Web client, rather than an official WhatsApp bot API. For a personal session use the persistent storage above; service-scale deployment needs a different authentication store.

See FREE_HOSTING.md for zero-budget options and HOSTING_OPTIONS.md for paid provider recommendations and the single-volume Railway setup. See ACCESS.md for the default-disabled chat policy.
