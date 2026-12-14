# websteal bot

A Discord bot for the websteal server, plus a web dashboard at the root of the
same process. Worlds, players and leaderboards come live from **websteal.top**.

**New here, or setting it up on a phone?** Read
[START-HERE.md](START-HERE.md) first: the same steps as below, in plain words,
with what to tap and what you should see.

Not affiliated with websteal — it reads the site's public API:
`/api/top` (richest, longest, most played worlds) and `/api/profile/<handle>`.

## What the bot does

| Command | What it shows |
| --- | --- |
| `/help` | every command, with buttons into websteal |
| `/site` | links to Discover, Rising, Leaderboards, Create, Avatar, Arcade, Bux, Friends |
| `/discover` | the five most played worlds right now, each a button that plays it |
| `/top [board]` | live leaderboard: richest bux, longest played, top worlds |
| `/profile <handle>` | a player's card: name, badges, joined, worlds, followers, friends |
| `/rank <handle> [board]` | where that player sits on the richest or longest board, and who is ahead |
| `/compare <player> <other>` | two players side by side, with links to both profiles |
| `/world <name>` | finds a world by name among the most played, with a button to play it |
| `/random` | drops you into a random world from that list |
| `/arcade [game]` | the seven free cabinets, or one of them |
| `/poll` | a question with up to four choices as buttons; tap again to take a vote back |
| `/giveaway` | a prize, a length and a number of winners; draws when the time is up |
| `/suggest` | puts an idea in the suggestions channel with 👍 and 👎 and a thread |
| `/rising` | who gained the most bux since the last daily check |
| `/userinfo [member]` | join date, account age, roles and top role |
| `/changelog` | what the last three updates brought |
| `/eightball`, `/roll`, `/coinflip`, `/choose` | a little fun, no settings needed |
| `/server` | this server: members, channels, roles, boosts, when it was made, its owner |
| `/invite` | the bot's invite link and the dashboard address, shown only to you |
| `/ping` | round trip, uptime, servers, gateway |

On its own it also:

- welcomes new members in the channel picked on the dashboard (needs the
  Server Members intent, see below),
- says goodbye in its own channel when someone leaves,
- posts the leaderboard in the channel picked on the dashboard, every N hours,
- posts when the most played world on websteal changes,
- announces each new version in the update notes channel, once, with what changed,
- sets its presence to “Watching websteal.top”.

## The dashboard

`http://localhost:3000` (or the address your host gives you):

- **Live** — bot state, server count, uptime, and the three websteal leaderboards.
- **Websteal** — websteal.top in a frame, the arcade cabinets and quick links.
- **Server** — one collapsible group per subject: welcome and goodbye, leaderboards, automatic messages, moderation, tickets and roles, status and updates. Saved together with the button at the bottom.
  Saved to `data/config.json`, which the bot reads while it runs.
  The monthly post reports the current all-time leader, not plays during the month;
  websteal's public leaderboard does not provide monthly counts. It posts once per
  UTC calendar month when the bot is online. Recurring messages post when enabled
  and then at the selected interval. On a host with temporary storage, settings
  and posting history are lost on restart; set `SETTINGS_CHANNEL_ID` (below) to stop
  that happening.
  To moderate links or blocked phrases, enable Message Content Intent in the
  Discord Developer Portal, set `MESSAGE_CONTENT_INTENT=true` on the host, and
  grant the bot Manage Messages. Moderators with Manage Messages are exempt.
  Status cards in the alerts channel say in plain words when the bot starts,
  joins a server, loses the connection, or something fails — the technical detail
  stays in the server log. The button under the channels sends a test card.
  Mod alerts report every message moderation removes, with the author, channel,
  reason, what matched, and the text. Both are off until a channel is picked.
- **Commands** — what the bot registers.
- **Moderation** — the open tickets and the last fifty entries of the mod log, read live through the bot.

**Update notes.** Pick a channel under **Server → Update notes channel**. `CHANGELOG.md`
in this repository holds one entry per version, newest first. When a new version
starts up, the bot posts that entry there once — the last announced version is
kept with the settings, so a restart or a second deploy does not repeat it. So
every update is announced by itself: add an entry to `CHANGELOG.md`, deploy, done.
`/changelog` shows the last three entries on demand.

The dashboard opens with a password box, and asks again every time the page is
loaded or reloaded: the token it gets is kept in the page's memory only, never in
a cookie, so a reload cannot skip it. The password is **0362**; set
`DASHBOARD_PASSWORD` on the host to change it. Five wrong tries from one address
wait 15 minutes.

## Biometric unlock

Off until you switch it on. Under **Server → Biometric unlock**, tick **Allow Face
ID or fingerprint**, then tap **Add this device**: the browser asks where to keep
the key — its own step, Passwords or Bitwarden, which no website can skip — and
then for Face ID, Touch ID or your fingerprint, and the bot keeps the matching
public key. From then on the login box offers **Unlock with Face ID or
fingerprint** next to the password. Up to three devices; each is listed with the
day it was added and a **Remove** button. Switch it off and the login asks for the
password only, with the devices kept for next time.

This is WebAuthn, done in the browser and checked on the server with `node:crypto`
— the signed challenge is verified against the stored key, so only a public key is
ever kept and a copy of the settings message cannot be used to sign in. It needs
https (Render and the preview both are) and a device with a screen lock. A failed
or cancelled prompt changes nothing.

## The moderation panel

Pick a channel under **Server → Moderation panel channel** and save: the bot posts
one message there with **Warn**, **Mute**, **Kick**, **Ban** and **Settings**
buttons, and keeps that same message on every restart.

Each button opens a form asking for the member (@mention or id), the reason and
the member's websteal handle. Mute takes minutes, ban takes days of messages to
delete. The action is carried out in Discord straight away, the member is told by
direct message, and the whole thing is written to the mod log channel with the
handle and a link to that websteal profile. Warn only writes the log entry and
tells the member.

**Settings** edits message moderation from inside Discord: turn it on or off,
remove links, set the blocked words, and set the mod log channel. Whoever uses it
needs Manage Server; the other buttons need Time Out Members, Kick Members or Ban
Members as appropriate, and the bot needs the same.

**About websteal itself:** websteal publishes no moderation API, so the bot cannot
suspend or ban an account there — it records the punishment against the member's
handle and posts it to the mod log, which is what websteal staff would need to act
on. If a moderation endpoint is ever available, set `WEBSTEAL_MOD_URL` and
`WEBSTEAL_MOD_TOKEN` and every warn, mute, kick and ban is sent there too.

## Tickets, suggestions and roles

- **Tickets** — pick a channel under **Server → Ticket panel channel** and save. One
  button there opens a private thread between the member and the staff, with
  **Claim** and **Close**; closing archives it and writes a line to the mod log.
  Needs Manage Threads, Create Private Threads and Send Messages in Threads.
- **Suggestions** — pick a channel under **Server → Suggestions channel**. `/suggest`
  posts there with 👍 and 👎 as real Discord reactions, so the count survives a
  restart, and opens a thread. Staff accept or decline with the two buttons.
- **Self-roles** — pick a channel and paste up to ten role ids under **Server →
  Self-roles**. The bot posts one menu; members add or remove a role themselves.
  It needs Manage Roles, and its own role must sit above the ones it hands out.
- **Auto-moderation** — four extra rules, off by default: Discord invites, more than
  five mentions, the same message three times in ten seconds, and messages in
  capitals. They work alongside the links and blocked words, and need
  `MESSAGE_CONTENT_INTENT=true` like the rest of the message moderation.

The **Moderation** tab lists the open tickets and the last fifty mod log entries.

## Setup

1. **Make the bot** at <https://discord.com/developers/applications> → *New
   Application* → *Bot* → *Reset Token*, and copy the token.
2. On the *Bot* page, tick **Server Members Intent** if you want welcome
   messages, and set `MEMBERS_INTENT=true` when you do.
3. Copy the *Application ID* from *General Information* for the invite below.
4. **Invite it** to your server. Once the bot is online it knows its own id, so
   the dashboard's **Server** tab has an *Invite it to the server* button that
   asks for nothing. That link carries `bot` + `applications.commands` and the
   permissions view channels, send messages, embed links, read history, manage
   messages, time out members, kick and ban, threads, roles and reactions. Without
   a running bot, make the same link on the app's *OAuth2* → *URL Generator*.

5. Put the token in `.env` (copy `.env.example`). The bot registers its
   commands in every server it is in as soon as it starts, so they appear within
   seconds of it coming online; `GUILD_ID` is only needed when a server's commands
   should be there before the bot is invited.

6. Run it:

   ```bash
   npm install
   npm start
   ```

   The bot and the dashboard start together; `/ping` in your server tells you
   whether both are up.

## Hosting on Render

Render runs the included `Dockerfile` as is, but it builds from a GitHub
repository, so this project has to be pushed there first: in Files, the branch
button at the bottom, then Push (GitHub sign-in is on the Integrations tab).
Private is fine.

1. Push the repository to GitHub.
2. On <https://dashboard.render.com> → *New* → *Blueprint* → pick the repository.
   `render.yaml` is read, and Render asks for one value: `DISCORD_TOKEN`, the
   only secret here. Everything else is in the *Environment* tab if you want it.
3. Save it and wait for the first build — a couple of minutes.
4. Open the address Render gives the service: that is the dashboard. Its pill
   should read `online · 1 server`.

Two things worth knowing on the free plan:

- **It sleeps.** A free service stops after 15 minutes with no traffic, and the
  bot goes offline with it. On Render the service knows its own address
  (`RENDER_EXTERNAL_URL`) and asks itself for `/healthz` every 10 minutes, so
  it stays awake by itself. Nothing to set up; if it still sleeps, a paid
  instance ($7 a month, Starter) is the other way.
- **Its disk is temporary.** Settings saved on the dashboard are written to  `data/config.json`, and the next deploy or restart throws that file away. So the
  bot also keeps the whole configuration in one message of its own in Discord and
  reads it back the moment it starts: it looks for that message in the channels it
  can read, and writes it on the first save when there is none yet. That means a
  deploy changes nothing, with nothing to set up. `SETTINGS_CHANNEL_ID` is only for
  choosing the channel yourself — use a private one (say `#bot-settings`) that only
  the bot and your moderators can see; otherwise the bot prefers a channel named
  like `#mod-log`, `#bot-settings` or `#staff`, and falls back to the first channel
  it may post in. The dashboard says `saved and kept` when the settings reached
  Discord.

A channel id comes from Discord with Developer Mode on (Settings → Advanced):
right-click the channel → Copy Channel ID.

## Files

```
src/index.js          starts the bot and the dashboard in one process
START-HERE.md         the setup in plain words, for a phone
src/websteal.js       websteal links, arcade list, cached API reads
src/store.js          data/config.json (welcome and leaderboard settings)
src/bot/index.js      login, command registration, welcome, leaderboard loop
src/bot/alerts.js     maintenance and mod alerts
src/bot/moderation.js the panel's buttons, forms and punishments
src/bot/settingsSync.js  keeps the settings in a Discord channel across deploys
src/bot/updates.js    reads CHANGELOG.md and announces a new version once
src/bot/tickets.js    the ticket button, its private threads, claim and close
src/bot/roles.js      the self-role menu
src/bot/automod.js    the message rules moderation applies
src/bot/suggestions.js  suggestions, their reactions and the staff decision
src/bot/boards.js     how the three leaderboards read in a message
src/bot/commands/     one file per slash command
src/web/server.js     the dashboard's API and static files
src/web/webauthn.js   biometric unlock: the challenge and the signature check
public/               the dashboard itself
render.yaml           the Render blueprint (Dockerfile, env vars, /healthz)
data/config.json      written once you save settings (not in git)
```
