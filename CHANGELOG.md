## 1.3.1
- Face ID unlock is off until it is switched on under **Server → Biometric unlock**: until then the login asks for the password only, and no device can be added. Switching it off again keeps the added devices for next time.

## 1.3.0
- Biometric unlock: add this device once with the password, then open the dashboard with Face ID, Touch ID or a fingerprint. The browser signs a challenge and the bot checks the signature against the public key it kept, so nothing that could sign in on its own is stored.
- Up to three devices, each listed with when it was added and a Remove button.
- Unlocking with a device goes through the same rate limit as a wrong password.

## 1.2.1
- The Server tab is six collapsible groups instead of one long list, with the Save button always in reach at the bottom and a Refresh button on the Moderation tab.

## 1.2.0
- Tickets: one button opens a private thread with staff, with Claim and Close.
- Suggestions: /suggest posts an idea with real reactions and a thread; staff accept or decline.
- Self-roles: a menu of roles picked on the dashboard, members add or remove one.
- Sharper moderation: Discord invites, mass mentions, repeated messages and all-caps.
- /rising, and a daily post of who gained the most bux since the last check.
- /eightball, /roll, /coinflip and /choose.
- A Moderation tab on the dashboard showing open tickets and the mod log.
- Status cards in a public channel now say what happened in plain words; the technical detail stays in the server log.

## 1.1.0
- Polls with buttons to vote, and the same buttons to take a vote back.
- Giveaways with an Enter button and a draw when the time is up.
- `/userinfo` for a member's join date, roles and account age.
- A goodbye message when someone leaves, next to the welcome one.
- A watcher that posts in a channel when the most played world on websteal changes.
- This changelog, and automatic announcements of it in a channel you pick.

## 1.0.0
- Thirteen commands over websteal: profiles, ranks, comparisons, worlds, the arcade.
- A moderation panel with warn, mute, kick, ban and settings buttons.
- Maintenance and mod alert channels.
- Settings kept in Discord so a deploy cannot wipe them.
