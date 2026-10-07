# Hosting options for Josh System

**Zero budget:** read [FREE_HOSTING.md](FREE_HOSTING.md) first. Railway, DigitalOcean and Render paid services below require money.

## Railway — easiest managed setup
Official pricing: https://railway.com/pricing
Official volume guidance: https://docs.railway.com/volumes/reference

The Hobby plan has a $5 monthly minimum, with $5 of included usage; resource usage can cost more. Configure a spending limit/alert. Use one service and one replica.

1. Connect your GitHub account in Railway, create a project from the private josh421-creator/JOSHSYSTEM repo, and deploy its Dockerfile.
2. Attach a persistent volume at **/app/cache**.
3. Set these variables:
   - PAIRING_NUMBER: the bot's full number with country code and no +.
   - OWNER_NUMBER: your separate personal number, or blank to make the linked account the owner.
   - SQLITE_PATH=/app/cache/database/data.sqlite
   - PORT=7030
   - HOST=127.0.0.1
   - RAILWAY_RUN_UID=0 (Railway documents this override for Docker images that otherwise run under a non-root UID and cannot write their volume).
4. Leave API_TOKEN blank and omit a public domain. This bot needs outbound WhatsApp connectivity; you do not need to publish its pairing endpoint.
5. Disable service sleeping/serverless mode if enabled. The WhatsApp socket requires a continuously running process.
6. Read the pairing code in the service's private logs. Link it on your phone under WhatsApp → Linked devices → Link with phone number instead.
7. Send !on as the owner in the chosen chat, then !help.
8. Keep the volume when redeploying. It contains sessions, roles, bans, chat permissions, leaderboards and (with SQLITE_PATH above) the SQLite database. Game board images are temporary; active games/menu prompts in memory reset when the bot restarts.

These steps describe a fresh deployment. If migrating an existing database, stop the old bot and copy its SQLite file into the new persistent database path before starting. Merely setting SQLITE_PATH does not migrate existing balances.

## DigitalOcean VPS — predictable server resources
Official pricing: https://www.digitalocean.com/pricing/droplets

A Basic 1 GB Droplet is listed at $6/month; 2 GB is $12/month. For this bot's native graphics/media modules, 2 GB is a reasonable starting point, subject to actual workload. Use the Docker Compose deployment in HOSTING.md. You manage Linux updates, backups and SSH access.

## Render — another managed option
Official persistence guidance: https://render.com/docs/disks

Use a paid background worker and a persistent disk; Render's default filesystem is ephemeral. Mount a disk at /app/cache for a Docker deployment and set SQLITE_PATH to /app/cache/database/data.sqlite, with a writable volume. Check current compute/disk pricing before choosing a plan. Do not treat a free sleeping web service as permanent bot hosting.

Recommendation: Railway for the easiest setup; a Docker VPS if you prefer direct control and fixed resources. The bot has not been deployed to any hosting account by these source changes.
