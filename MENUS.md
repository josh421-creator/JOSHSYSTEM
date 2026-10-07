# Josh System operator menus

Enable the current chat with **!on** first. Unknown input, unauthorized requests and commands in disabled chats remain silent.

| Entry point | Console |
| --- | --- |
| `!start`, `!menu`, `!help` | Main console: operator, access level, session uptime and permitted module directories |
| `!help <category>` | Categorized command directory |
| `!help <command>` | Command usage, required access and cooldown |
| `!stats`, `!status`, `!ping` | Runtime telemetry: session count, process memory, uptime and registry counts |
| `!manager` | Owner session console: link, prefix, delegation, status, pause/resume and sign out |
| `!whoami`, `!role`, `!admin`, `!access` | Access and delegation consoles |
| `!settings`, `!cmd`, `!shell`, `!eval`, `!run` | Configuration, module management and execution consoles, subject to access requirements |
| `!groupinfo`, `!thread`, `!group`, `!poll` | Group inspection, registry, messaging policy and poll composition |
| `!shop`, `!inventory`, `!balance`, `!net`, `!leaderboard` | Economy catalog, inventory, receipts, profile and rankings |
| `!auction`, `!lottery`, `!crypto` | Auction/pool dashboards and market snapshots |
| `!quiz`, `!quiz help`, `!quiz leaderboard` | Subject selection, help, question/answer console and rankings |
| `!ytb`, `!autolink`, `!logo`, `!lyrics` | Media search, controls, style selection and usage |
| `!chess`, `!checkers`, `!mine`, `!spellingbee` | Branded game boards and explicit `!` reply instructions |
| `!uptime`, `!uptime list` | Website monitoring controls, dashboard and incident/recovery reports |
| Server startup | Boot console with build, Node.js runtime, loaded modules and linking instructions |

Menus share a Josh System panel style with labeled fields, numbered choices where appropriate and contextual next commands. Plain conversational content, such as translations, retains its content format. Media and game board images retain their existing functionality.

`!start` opens the main console; it does not grant permissions or enable a chat. `!group` manages whether group members can send messages; `!groupinfo` inspects the group. Reply to the actual menu/board message with the indicated `!` choice. All account-manager prompts use `!`, including phone numbers and sign-out confirmation.
