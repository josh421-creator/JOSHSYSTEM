# Free hosting for Josh System

Checked 8 October 2026. This bot needs a continuously running Node.js 22 process, outbound WhatsApp Web connections and persistent files. Static sites and short-lived functions cannot provide that. No host has been provisioned or tested with a live WhatsApp session by this code update.

## Choose a host

| Host | Published free offer | Important limits for this bot |
| --- | --- | --- |
| [Raven Host](https://ravenhost.space/) | No card; Node.js 22; 512 MB RAM, 5 GB disk; advertises no sleep and automatic crash restart | Best first no-card candidate. Native dependencies, available capacity and actual resource use still need a deployment check. The free tier is provided as-is and does not guarantee uninterrupted uptime or backups. |
| [Wispbyte](https://wispbyte.com/) | No card; 512 MB RAM, 1 GB storage; advertises 24/7 hosting | Requires a login every two weeks. Confirm that its selected runtime is Node.js 22+, allows WhatsApp bots and contains this bot's native build tools. Limited storage and memory leave less room for media. |
| [Oracle Always Free](https://www.oracle.com/cloud/free/) | A persistent Linux VM; current Arm allowance is 2 OCPUs and 12 GB RAM total, plus 200 GB combined boot/block storage | Stronger resources and full Docker control. Card verification is required, with possible temporary authorization holds. Capacity can be unavailable and idle VMs may be reclaimed. No free-tier uptime SLA. Select only Always Free resources. |
| [KataBump](https://katabump.com/en/whatsapp-bot-hosting) | Explicit WhatsApp hosting; persistent files; free plan | 308 MB RAM, 716 MB disk and 25% CPU; manual free renewal every four days. Too constrained to recommend for this complete graphics/media bot without measuring it first. Verify Node.js 22 availability. |

Recommendation: try Raven Host if you cannot provide a card. Oracle is the more capable Docker option if card verification is possible. Neither is a promise of guaranteed free hosting forever. The 512 MB plans are candidates for one lightly used linked account, not a capacity claim for concurrent media processing.

Official sources:

- Raven: [plan and runtime](https://ravenhost.space/), [terms and backups](https://ravenhost.space/terms).
- Wispbyte: [free plan and renewal](https://wispbyte.com/blog/free-hosting-comparison), [startup settings](https://wispbyte.com/kb/startup-settings).
- Oracle: [current compute/storage allowances and reclamation](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [signup/card requirements](https://www.oracle.com/cloud/free/faq/).
- KataBump: [free plan limits and four-day renewal](https://katabump.com/en/), [Node.js setup](https://docs.katabump.com/guides/nodejs).

## Deploy on a free Node.js control panel

These are the settings for Josh System. Panel labels vary; confirm the provider's available runtime before uploading your session credentials.

1. Create your own account on the chosen host and select the free Node.js/app server. Choose Node.js **22 or newer** with a Debian/Ubuntu-compatible runtime. Run **one process / one replica**.
2. Open the private [GitHub repository](https://github.com/josh421-creator/JOSHSYSTEM), choose **Code → Download ZIP**, upload it to the host's file manager and extract it. Move its contents into the server root: `package.json`, `package-lock.json` and `index.js` must be directly at that root. Do not upload your local `node_modules`, `.git`, old session credentials or database files for a fresh installation.
3. Install dependencies using the panel's install action. If it provides a shell, use:

   ```bash
   node --version
   npm ci --omit=dev --no-audit --no-fund
   ```

4. Set the startup file to **index.js**, or set the startup command to **npm start** if the panel accepts a command. Do not run `josh.js` directly: `index.js` supervises the runtime after failures.
5. Copy `.env.example` to `.env` using the file manager, and enter these settings privately:

   ```dotenv
   PAIRING_NUMBER=260YOURBOTNUMBER
   OWNER_NUMBER=
   HOST=127.0.0.1
   PORT=7030
   API_TOKEN=
   ```

   Use actual digits with the country code and no `+`. Leave `OWNER_NUMBER` blank if the linked bot number is your owner account; otherwise enter your personal number. Keep `API_TOKEN` blank to disable HTTP pairing. Keep the health endpoint private. If the host requires a public HTTP listener for health checks, use its assigned `PORT` and `HOST=0.0.0.0`, while keeping HTTP pairing disabled. A bot-only app should not need a public domain.

6. Start the server. Look for the **JOSH SYSTEM / BOOT CONSOLE** and then the private pairing code or QR. On your phone use **WhatsApp → Linked devices → Link a device → Link with phone number instead**, and enter that code. If using QR, leave `PAIRING_NUMBER` blank and scan the console QR instead.
7. Wait for the connection-success log. In your intended chat send **!on**, then **!start** and **!stats**. The owner enables private chats; native group admins or authorized bot admins can enable groups. A running server without a linked WhatsApp session cannot respond.
8. Restart once and confirm the account reconnects without pairing again, roles remain and the enabled chat still works. This checks whether the host actually preserves your files. Renew/login on the host's required schedule.

### Native dependencies and memory

SQLite, Sharp and the canvas renderer use native binaries. A matching Linux runtime may use their prebuilt binaries; otherwise the install needs Python 3, make, a C++ compiler and Git. Media tools also need FFmpeg. Our Dockerfile includes these tools. If the panel cannot install a dependency and does not offer a suitable image, that panel cannot run this complete bot unchanged; use the Oracle Docker setup below instead.

Do not fix installation failures with `--ignore-scripts`: that can leave native modules unusable. Read the install log before linking your phone. Watch **!stats → PROCESS** and the host's own memory meter; the host meter includes other processes and container limits that OS-level host RAM figures may not show. If a 512 MB server is repeatedly killed, avoid simultaneous media work or choose a larger free VM. A JavaScript heap limit alone does not bound native image buffers or total process memory.

### Preserve and back up state

Keep these directories across restarts and updates:

- `cache/`: login sessions, account settings, chat permissions, role/bans policy, quiz leaderboard and monitoring settings.
- `utils/data/`: SQLite database unless `SQLITE_PATH` points elsewhere.
- `scripts/cmds/cache/` and `scripts/cmds/tmp/`: command-generated assets.

Stop the server before downloading a backup of the directories. Session backups contain credentials; keep them private. Replace only source files during updates. Do not delete the persistent directories or overwrite `.env`. If moving SQLite to a new path, stop the bot and copy the old database first.

## Oracle Always Free with Docker

1. Register at [Oracle Cloud Free Tier](https://signup.oraclecloud.com/). Select a home region with capacity; Always Free compute must be in that home region. The choice is important because free capacity varies.
2. Create an **Always Free-eligible Ubuntu VM** using `VM.Standard.A1.Flex` when available. A single 1 OCPU / 6 GB instance is within the currently published 2 OCPU / 12 GB total allowance. A 50 GB boot disk is within the 200 GB combined storage allowance. Check the console's Always Free labels and your current limits before creating resources; exclude paid extras and do not rely on expiring trial credits.
3. Keep SSH restricted to your access needs; the bot does not require an internet-facing pairing port. Connect using the VM's SSH key.
4. Install Docker Engine and Compose from the [official Ubuntu guide](https://docs.docker.com/engine/install/ubuntu/).
5. Follow [HOSTING.md](HOSTING.md) to authenticate to your private repo, clone it, create `.env`, run `docker compose up -d --build` and link WhatsApp. The repository's Dockerfile builds from source for the VM architecture and includes native build dependencies; an actual Arm deployment still needs to pass its build and connection checks.
6. Keep backups. Oracle can reclaim idle Always Free compute, so a lightly used bot does not guarantee the VM will be retained. Do not add artificial load to evade the provider's idle rules.

## Free offers that do not fit continuous operation

[Render free web services](https://render.com/docs/free) sleep after 15 minutes without inbound traffic and lose local filesystem changes on restarts or spin-down; free persistent disks are unavailable. [Koyeb free instances](https://www.koyeb.com/docs/reference/instances) scale to zero after an hour without traffic, cannot run as worker services and cannot attach volumes. Neither provides the continuous process and persistent login storage this bot needs by default.

Keep-alive pings do not solve filesystem loss, resource caps or a provider's acceptable-use rules. Short promotional credits are temporary funding, not a permanent zero-cost server.
