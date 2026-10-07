# Josh System access controls

Josh System is silent until an authorized operator enables a chat with **!on**. Unknown commands, disallowed commands, banned users and disabled chats do not receive error or help messages. This changes the earlier default: after upgrading, enable each wanted chat explicitly.

## First use
1. Link the bot account.
2. As the owner, send **!on** in the private chat or group you want to use.
3. Send **!help**. The command console lists only commands permitted for your current role.
4. Use **!off** to stop responses in that chat. A reply confirms the change once, then the chat stays silent.
5. Enable each new chat separately. Child bot accounts have separate chat enablement records.

Only the owner, delegated admins or actual WhatsApp group admins can enable/disable a chat. A group admin's WhatsApp privileges do not automatically grant global bot-administration privileges.

## Hierarchy

| Level | Access |
| --- | --- |
| Owner | All bot policy controls, roles, settings, code execution and account management |
| Admin | Enable chats, public/trusted features, and lower-level moderation |
| Moderator | Public/trusted features, ban/unban and lower-level moderation |
| Trusted | Public features, number tagging, and modules configured to require trusted access |
| User | Public modules inside enabled chats |

Groups still require appropriate WhatsApp permissions for the bot to remove/promote/demote users. Delegated roles do not change a person's WhatsApp group role.

Only the owner can change roles or command requirements. Nobody can ban the owner; delegated moderators/admins cannot manage peers or higher ranks. A persistent ban takes precedence over an otherwise delegated role.

## Commands
Use real full numbers with country code, without spaces, for the examples below.

| Command | Meaning |
| --- | --- |
| !on / !enable | Enable this chat |
| !off / !disable | Disable this chat |
| !whoami | Show your effective access level |
| !role 260XXXXXXXXX trusted | Give a number trusted access |
| !role 260XXXXXXXXX moderator | Delegate moderation |
| !role 260XXXXXXXXX admin | Delegate administrator access |
| !role 260XXXXXXXXX user | Revoke elevated access |
| !role list | Show the role registry |
| !access command quiz trusted | Require trusted access or above for quiz |
| !access command quiz reset | Restore the quiz's built-in requirement |
| !ban 260XXXXXXXXX | Suspend a lower-ranked number globally |
| !unban 260XXXXXXXXX | Restore that number's access |
| !admin add 260XXXXXXXXX | Alias for assigning admin |
| !admin remove 260XXXXXXXXX | Alias for assigning user |
| !profile @260XXXXXXXXX | Look up a number from the current private chat/group |
| !tag 260XXXXXXXXX hello | Mention a number in the current chat |
| !transfer 100 260XXXXXXXXX | Send points to a number |
| !help control | Show permitted control modules |
| !help ban | Show the ban module's syntax |

You can also use actual WhatsApp mentions or replies for target-based controls. A literal @number typed in a DM works even if WhatsApp does not create mention metadata. The bot resolves numbers using WhatsApp and known phone/LID mappings. Group-only commands stay silent in private chats. A tag posts in the current chat; it does not send a separate message to the target number, and WhatsApp decides how private-chat mentions display.

Increasing a command's requirement never lowers its built-in security requirement: shell, eval, command installation, policy changes and account linking remain owner-only.

Menus and game answers require !, such as !1, !A or !e2 e4. Interactive replies must quote the relevant bot prompt. Invalid selections in structured menus stay silent.

## Persistence and upgrade
Permissions, bans and enabled chats are stored in cache/accessPolicy.json, covered by the cache volume. Legacy admin IDs still work until you explicitly set that person to user with !role; explicit assignments take precedence. Optional private/whitelist settings can impose additional restrictions.

Back up persistent data before updating. Update/rebuild using HOSTING.md, then enable wanted chats with !on. Do not delete accessPolicy.json unless you intend to reset access controls.
