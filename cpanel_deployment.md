# Josh System on cPanel

Use this only if your provider supports Node.js 22+, native npm dependencies, persistent writable storage, long-lived outbound WebSocket connections, and an always-on process. Basic PHP/static hosting is insufficient.

Upload the repository without .env, session folders or node_modules. Set the application startup file to index.js, install dependencies with npm ci, and configure environment variables from .env.example. The application must keep cache/, utils/data/, scripts/cmds/cache/ and scripts/cmds/tmp/ writable.

Link WhatsApp using your private process terminal. Providers that cannot show the pairing code/QR or keep the process running are unsuitable. Follow HOSTING.md for the more predictable Docker deployment.
