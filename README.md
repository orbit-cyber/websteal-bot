# websteal bot

A Discord bot for the websteal server, plus a web dashboard at the root of the
same process. Worlds, players and leaderboards come live from **websteal.top**.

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
| `/arcade [game]` | the seven free cabinets, or one of them |
| `/ping` | round trip, uptime, servers, gateway |

On its own it also:

- welcomes new members in the channel picked on the dashboard (needs the
  Server Members intent, see below),
- posts the leaderboard in the channel picked on the dashboard, every N hours,
- sets its presence to “Watching websteal.top”.

## The dashboard

`http://localhost:3000` (or the address your host gives you):

- **Live** — bot state, server count, uptime, and the three websteal leaderboards.
- **Websteal** — websteal.top in a frame, the arcade cabinets and quick links.
- **Server** — welcome channel and message, leaderboard channel, board and interval.
  Saved to `data/config.json`, which the bot reads while it runs.
- **Commands** — what the bot registers.

Set `DASHBOARD_PASSWORD` on the host to make saving settings ask for a password.

## Setup

1. **Make the bot** at <https://discord.com/developers/applications> → *New
   Application* → *Bot* → *Reset Token*, and copy the token.
2. On the *Bot* page, tick **Server Members Intent** if you want welcome
   messages, and set `MEMBERS_INTENT=true` when you do.
3. Copy the *Application ID* from *General Information* for the invite below.
4. **Invite it** to your server. The short way — replace the id with your
   Application ID (permissions: view channels, send messages, embed links):

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=84992&scope=bot%20applications.commands
   ```

   The long way: on the app's *OAuth2* → *URL Generator*, tick `bot` and
   `applications.commands`, then View Channels, Send Messages, Embed Links and
   Read Message History, and open the link it makes. It should then show in your
   server's member list as offline, which is right until it is hosted.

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
   `render.yaml` is read, and Render asks for three values:
   `DISCORD_TOKEN`, `DISCORD_CLIENT_ID` and `GUILD_ID` (the rest are in the
   service's *Environment* tab whenever you want them).
3. Save it and wait for the first build — a couple of minutes.
4. Open the address Render gives the service: that is the dashboard. Its pill
   should read `online · 1 server`.

Two things worth knowing on the free plan:

- **It sleeps.** A free service stops after 15 minutes with no traffic, and the
  bot goes offline with it. On Render the service knows its own address
  (`RENDER_EXTERNAL_URL`) and asks itself for `/healthz` every 10 minutes, so
  it stays awake by itself. Nothing to set up; if it still sleeps, a paid
  instance ($7 a month, Starter) is the other way.
- **Its disk is temporary.** Settings saved on the dashboard are written to
  `data/config.json` and lost when Render restarts the service. Set
  `WELCOME_CHANNEL_ID`, `LEADERBOARD_CHANNEL_ID` and `WELCOME_MESSAGE` as
  environment variables to keep them, or add a disk.

A channel id comes from Discord with Developer Mode on (Settings → Advanced):
right-click the channel → Copy Channel ID.

## Files

```
src/index.js          starts the bot and the dashboard in one process
src/websteal.js       websteal links, arcade list, cached API reads
src/store.js          data/config.json (welcome and leaderboard settings)
src/bot/index.js      login, command registration, welcome, leaderboard loop
src/bot/boards.js     how the three leaderboards read in a message
src/bot/commands/     one file per slash command
src/web/server.js     the dashboard's API and static files
public/               the dashboard itself
render.yaml           the Render blueprint (Dockerfile, env vars, /healthz)
data/config.json      written once you save settings (not in git)
```
