// The web interface: one page that reads the bot's state, the live websteal
// leaderboards and the settings the bot uses.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { boards } from '../bot/boards.js';
import { readConfig, writeConfig } from '../store.js';
import { arcadeGames, getProfile, getTop, links, site } from '../websteal.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicDir = path.join(root, 'public');

const quickLinks = [
  { label: 'Discover', url: links.discover },
  { label: 'Rising', url: links.rising },
  { label: 'Leaderboards', url: links.leaderboards },
  { label: 'Create', url: links.create },
  { label: 'Avatar', url: links.avatar },
  { label: 'Arcade', url: links.arcade },
  { label: 'Bux', url: links.bux },
  { label: 'Friends', url: links.friends },
];

export function startWeb(client) {
  const app = express();

  app.use(express.json({ limit: '16kb' }));
  app.use(express.static(publicDir, { extensions: ['html'] }));

  // Render's health check, and what a free plan asks itself to stay awake.
  app.get('/healthz', (req, res) => {
    res.json({ ok: true, online: client.isReady() });
  });

  app.get('/api/status', (req, res) => {
    const user = client.user;
    // Once it is logged in, the bot knows its own application id, so the invite
    // link needs nothing typed in anywhere.
    const clientId = client.application?.id ?? user?.id ?? process.env.DISCORD_CLIENT_ID?.trim();

    res.json({
      online: client.isReady(),
      bot: user ? { tag: user.tag, avatar: user.displayAvatarURL({ size: 128 }) } : null,
      guilds: client.guilds.cache.size,
      uptimeSeconds: Math.round(process.uptime()),
      site,
      // The same permissions the README asks for in the portal's URL Generator.
      invite: clientId
        ? `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=84992&scope=bot%20applications.commands`
        : null,
      boards: Object.entries(boards).map(([key, board]) => ({ key, name: board.name, blurb: board.blurb })),
      quickLinks,
      arcade: arcadeGames.map((game) => ({ ...game, url: links.game(game.key) })),
      commands: [...client.commands.values()].map((command) => ({
        name: command.data.name,
        description: command.data.description,
      })),
    });
  });

  app.get('/api/top', async (req, res) => {
    try {
      res.json(await getTop());
    } catch (err) {
      res.status(502).json({ error: `websteal did not answer (${err.message})` });
    }
  });

  app.get('/api/profile/:handle', async (req, res) => {
    try {
      const profile = await getProfile(req.params.handle);
      if (!profile) {
        res.status(404).json({ error: 'No such handle on websteal.' });
        return;
      }
      res.json({ profile });
    } catch (err) {
      res.status(502).json({ error: `websteal did not answer (${err.message})` });
    }
  });

  app.get('/api/guild', (req, res) => {
    const guild = client.guilds.cache.get(process.env.GUILD_ID?.trim() ?? '') ?? client.guilds.cache.first();
    if (!guild) {
      res.json({ guild: null, channels: [] });
      return;
    }

    const channels = [...guild.channels.cache.values()]
      .filter((channel) => channel.isTextBased?.())
      .sort((a, b) => a.position - b.position)
      .map((channel) => ({ id: channel.id, name: channel.name }));

    res.json({ guild: { id: guild.id, name: guild.name }, channels });
  });

  app.get('/api/config', (req, res) => {
    res.json({ config: readConfig() });
  });

  app.post('/api/config', requirePassword, (req, res) => {
    const body = req.body ?? {};
    const current = readConfig();

    const config = writeConfig({
      welcomeChannelId: text(body.welcomeChannelId, 32),
      welcomeMessage: text(body.welcomeMessage, 500) || current.welcomeMessage,
      leaderboardChannelId: text(body.leaderboardChannelId, 32),
      leaderboardBoard: boards[body.leaderboardBoard] ? body.leaderboardBoard : current.leaderboardBoard,
      leaderboardIntervalHours: Math.min(168, Math.max(1, Number(body.leaderboardIntervalHours) || 24)),
    });

    res.json({ config });
  });

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Dashboard on http://localhost:${port}`));

  keepAwake();
  return app;
}

// Render's free plan stops a service after 15 minutes with no traffic, and the
// bot stops with it. Render gives the service its own address, so it can ask
// itself for the health page often enough to stay awake.
function keepAwake() {
  const address = process.env.RENDER_EXTERNAL_URL?.replace(/\/+$/, '');
  if (!address) return;

  console.log(`Keeping ${address} awake every 10 minutes`);
  setInterval(() => {
    fetch(`${address}/healthz`).catch(() => {});
  }, 10 * 60_000).unref();
}

function text(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function requirePassword(req, res, next) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password || req.get('x-dashboard-password') === password) {
    next();
    return;
  }
  res.status(401).json({ error: 'That dashboard password is not right.' });
}
