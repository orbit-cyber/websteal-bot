# Start here

Two things are being made, and this page is about both:

- a **robot** that lives in your Discord server and answers `/help`, `/top`,
  `/arcade` and the rest,
- a **web page** (the dashboard) that shows the same things in a browser.

The robot needs a home that is awake when your phone is not. That is what the
steps below do. About 20 minutes, and you only do it once.

Words used below, in plain English:

| Word | What it means here |
| --- | --- |
| **Discord** | the app your server is in. The robot lives there. |
| **token** | a long password Discord makes for the robot, like its house key. Keep it private. |
| **Render** | a web host. It keeps the robot awake day and night. |
| **dashboard** | the web page this project makes. It shows the leaderboards and has the invite button. |

---

## Part 1. Discord: make the robot

1. Open <https://discord.com/developers/applications> and sign in with your
   normal Discord account.
2. Tap **New Application**, type `websteal bot`, tap **Create**.
3. Down the left side, tap **Bot**.
4. Tap **Reset Token**, then **Yes, do it**. Discord shows a long line of letters
   and numbers. Tap the copy button beside it. **That is the token.**
5. Keep it to yourself: do not paste it into any chat, not even this one. If it
   gets lost, come back here and tap **Reset Token** for a new one.

You should now see a page with the robot's name and a token box.

## Part 2. Render: give the robot a home

1. Open <https://dashboard.render.com> and sign in with GitHub (tap
   **Get Started**, then **GitHub**).
2. Tap **New** (top right), then **Blueprint**.
3. Pick the repository `websteal-bot`. If it is not listed, tap
   **Configure account** and let Render see your repositories, then try again.
4. Render shows a short form with one box: **DISCORD_TOKEN**. Paste the token
   from Part 1 into it.
5. Tap **Deploy Blueprint**. Now wait. The screen says *Building* for about three
   minutes, and then *Live*.
6. Tap the address Render shows at the top, something like
   `https://websteal-bot-a1b2.onrender.com`. A dark green page opens: that is
   the dashboard. In its top right corner it says **online · 0 servers**.

If it says **offline** instead, the token was not pasted right. Go back to the
service's **Environment** tab, paste it again, and tap **Save**.

## Part 3. Discord: put the robot in your server

1. On that dark green page, tap the **Server** tab.
2. Tap **Invite it to the server**.
3. Discord asks which server: pick your websteal server, tap **Continue**, then
   **Authorize**.
4. Go back to the dark green page and reload it. It should now say
   **online · 1 server**.

## Part 4. Try it

1. Open your Discord server, in any channel where you can type.
2. Type `/help` and tap the bot's name in the list that appears.
3. A card appears with every command. Try `/top`, `/discover` and `/arcade`.

That is it. The robot stays awake because it asks itself for a small health page
every ten minutes.

---

## If something is wrong

| What you see | What to do |
| --- | --- |
| The page says **offline** | The token is missing or wrong. Render → *Environment* → paste it → *Save*. |
| The page is blank | Wait a minute and reload; the first visit after a sleep is slow. |
| `/help` is not in Discord's list | The invite was made without the commands permission. Invite again from the **Server** tab. |
| The robot is in the server but silent | It is offline (see the page's top right), or it cannot type in that channel: give it Send Messages and Embed Links there. |
| The leaderboards on the page say “did not answer” | websteal's own server was asleep; it is tried again every minute. |

## Two things to know

- **Orders to save channels can be lost.** Settings you save on the dashboard live
  in a file on Render, and Render throws the file away when it restarts the
  service. If you use the welcome message or the leaderboard post, copy the two
  channel ids into Render's *Environment* tab as `WELCOME_CHANNEL_ID` and
  `LEADERBOARD_CHANNEL_ID`, and they survive.
- **A paid Render plan is not needed** for any of this, but a free service sleeps
  after 15 quiet minutes. The dashboard page asks itself for `/healthz` every ten
  minutes to keep it awake, so leave that alone.

A channel id: in Discord, Settings → Advanced → Developer Mode on, then
right-click the channel → **Copy Channel ID**.
