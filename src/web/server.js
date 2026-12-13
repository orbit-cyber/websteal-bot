// The web interface: one page that reads the bot's state, the live websteal
// leaderboards and the settings the bot uses.

import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { alert, field } from '../bot/alerts.js';
import { boards } from '../bot/boards.js';
import { pushSettings } from '../bot/settingsSync.js';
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

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '16kb' }));

  // Render's health check remains available without logging in.
  app.get('/healthz', (req, res) => {
    res.json({ ok: true, online: client.isReady() });
  });

  const attempts = new Map();
  app.get('/login', (req, res) => {
    if (!process.env.DASHBOARD_PASSWORD || loggedIn(req)) return res.redirect('/');
    return res.type('html').send(loginPage());
  });

  app.post('/login', (req, res) => {
    const password = process.env.DASHBOARD_PASSWORD;
    if (!password) return res.redirect('/');
    const now = Date.now();
    // Prune expired entries so the in-memory limiter does not grow forever.
    for (const [ip, entry] of attempts) {
      if (entry.expires <= now) attempts.delete(ip);
    }
    const entry = attempts.get(req.ip);
    if (entry?.count >= 5) return res.status(429).type('html').send(loginPage('Too many wrong passwords. Try again in 15 minutes.'));
    if (!safeEqual(String(req.body?.password ?? ''), password)) {
      const count = (entry?.count ?? 0) + 1;
      attempts.set(req.ip, { count, expires: count >= 5 ? now + 15 * 60_000 : entry?.expires ?? now + 15 * 60_000 });
      if (count >= 5) return res.status(429).type('html').send(loginPage('Too many wrong passwords. Try again in 15 minutes.'));
      return res.status(401).type('html').send(loginPage('Wrong password. Please try again.'));
    }
    attempts.delete(req.ip);
    res.cookie('dashboard_session', sessionValue(password), {
      httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: 12 * 60 * 60_000, path: '/',
    });
    return res.redirect('/');
  });

  app.get('/logout', (req, res) => {
    res.clearCookie('dashboard_session', { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });
    res.redirect('/login');
  });

  app.use((req, res, next) => {
    if (!process.env.DASHBOARD_PASSWORD || loggedIn(req)) return next();
    // Preserve the existing header-based API client for settings updates.
    if (req.path === '/api/config' && req.method === 'POST' && validHeader(req)) return next();
    if (req.path === '/api' || req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please log in.' });
    return res.redirect('/login');
  });
  app.use(express.static(publicDir, { extensions: ['html'] }));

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

  app.post('/api/config', requirePassword, async (req, res) => {
    const body = req.body ?? {};
    const current = readConfig();

    const config = writeConfig({
      welcomeChannelId: text(body.welcomeChannelId, 32),
      welcomeMessage: text(body.welcomeMessage, 500) || current.welcomeMessage,
      leaderboardChannelId: text(body.leaderboardChannelId, 32),
      leaderboardBoard: boards[body.leaderboardBoard] ? body.leaderboardBoard : current.leaderboardBoard,
      leaderboardIntervalHours: Math.min(168, Math.max(1, Number(body.leaderboardIntervalHours) || 24)),
      monthlyChannelId: text(body.monthlyChannelId, 32),
      automationChannelId: text(body.automationChannelId, 32),
      automationMessage: text(body.automationMessage, 500),
      automationIntervalHours: Math.min(720, Math.max(1, Number(body.automationIntervalHours) || 24)),
      moderationEnabled: body.moderationEnabled === true,
      moderationBlockLinks: body.moderationBlockLinks === true,
      moderationBlockedWords: text(body.moderationBlockedWords, 1000),
      alertsChannelId: text(body.alertsChannelId, 32),
      modLogChannelId: text(body.modLogChannelId, 32),
    });

    // Kept in the settings channel when one is set, so a deploy cannot lose it.
    const kept = await pushSettings(client);
    res.json({ config, kept });
  });

  // Sends one real alert, so the channels can be checked without waiting for a
  // disconnect or a failed command to happen.
  app.post('/api/alerts/test', async (req, res) => {
    if (!readConfig().alertsChannelId) {
      res.status(400).json({ error: 'Pick a maintenance alerts channel and tap Save settings first.' });
      return;
    }

    try {
      const channel = await alert(
        client,
        'info',
        'Test alert',
        'Everything below is in every maintenance alert. Nothing is wrong — somebody pressed “Send a test alert”.',
        [field('Triggered by', 'The dashboard button', false)],
      );
      if (!channel) throw new Error('that channel is gone, or the bot cannot post in it');
      res.json({ sent: true });
    } catch (err) {
      res.status(502).json({ error: `Could not send: ${err.message}` });
    }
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

function safeEqual(a, b) {
  const digest = (value) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function sessionValue(password) {
  return crypto.createHmac('sha256', password).update('dashboard-session').digest('hex');
}

function loggedIn(req) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return true;
  const cookie = (req.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith('dashboard_session='));
  const value = cookie?.slice('dashboard_session='.length) ?? '';
  return safeEqual(value, sessionValue(password));
}

function validHeader(req) {
  const password = process.env.DASHBOARD_PASSWORD;
  const header = req.get('x-dashboard-password');
  return !!password && typeof header === 'string' && safeEqual(header, password);
}

function loginPage(message = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dashboard login</title><style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101914;color:#eef6ef;font:16px system-ui,sans-serif;padding:24px}main{width:100%;max-width:380px;padding:28px;background:#1b2a20;border:1px solid #344b39;border-radius:16px}h1{font-size:24px;margin:0 0 12px}p{color:#ffb1a9}label{display:block;margin:20px 0 8px}input,button{width:100%;font:inherit;border-radius:8px;padding:12px}input{background:#101914;color:white;border:1px solid #68816c}button{margin-top:16px;background:#80c88f;color:#102216;border:0;font-weight:700;cursor:pointer}
  </style></head><body><main><h1>Dashboard login</h1>${message ? `<p role="alert">${message}</p>` : ''}<form method="post" action="/login"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button type="submit">Log in</button></form></main></body></html>`;
}

function requirePassword(req, res, next) {
  if (!process.env.DASHBOARD_PASSWORD || loggedIn(req) || validHeader(req)) {
    next();
    return;
  }
  res.status(401).json({ error: 'That dashboard password is not right.' });
}
