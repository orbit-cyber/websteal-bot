// The web interface: one page that reads the bot's state, the live websteal
// leaderboards and the settings the bot uses.

import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { alert, field } from '../bot/alerts.js';
import { boards } from '../bot/boards.js';
import { ensureModPanel } from '../bot/moderation.js';
import { ensureRolePanel } from '../bot/roles.js';
import { ensureTicketPanel } from '../bot/tickets.js';
import { pushSettings } from '../bot/settingsSync.js';
import { checkAssertion, checkRegistration, loginOptions, newChallenge, registerOptions } from './webauthn.js';
import { readConfig, writeConfig } from '../store.js';
import { arcadeGames, getProfile, getTop, links, site } from '../websteal.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicDir = path.join(root, 'public');

// Dashboard tokens handed out by /api/login, and how long each one is good for.
const sessions = new Map();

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

  // The dashboard asks for the password every time it is loaded or reloaded:
  // the page keeps the token it gets from /api/login in memory only, never in a
  // cookie or in storage, so a reload throws it away. The biometric steps have to
  // be reachable before a login, which is why they are listed here.
  const openPaths = new Set([
    '/api/login',
    '/api/webauthn/available',
    '/api/webauthn/login/options',
    '/api/webauthn/login',
  ]);

  app.use('/api', (req, res, next) => {
    if (openPaths.has(req.originalUrl.split('?')[0])) return next();
    if (validToken(req) || validHeader(req)) return next();
    return res.status(401).json({ error: 'Please log in.', login: true });
  });

  const attempts = new Map();

  app.post('/api/login', (req, res) => {
    const now = Date.now();
    // Prune expired entries so the in-memory limiter does not grow forever.
    for (const [ip, entry] of attempts) {
      if (entry.expires <= now) attempts.delete(ip);
    }

    const entry = attempts.get(req.ip);
    if (entry?.count >= 5 && entry.expires > now) {
      return res.status(429).json({ error: 'Too many wrong passwords. Try again in 15 minutes.' });
    }

    if (!safeEqual(String(req.body?.password ?? ''), dashboardPassword())) {
      const count = (entry?.count ?? 0) + 1;
      attempts.set(req.ip, { count, expires: now + 15 * 60_000 });
      if (count >= 5) return res.status(429).json({ error: 'Too many wrong passwords. Try again in 15 minutes.' });
      return res.status(401).json({ error: 'Wrong password. Try again.' });
    }

    attempts.delete(req.ip);
    return res.json({ token: issueToken() });
  });

  app.post('/api/logout', (req, res) => {
    sessions.delete(req.get('x-dashboard-token') ?? '');
    res.json({ ok: true });
  });

  // --- biometrics ------------------------------------------------------
  // A challenge is asked for, answered by the device, and thrown away, so a
  // recorded answer cannot be used twice.
  const challenges = new Map();

  function challenge(kind) {
    const now = Date.now();
    for (const [key, entry] of challenges) {
      if (entry.expires <= now) challenges.delete(key);
    }

    const id = newId();
    const value = newChallenge();
    challenges.set(id, { kind, value, expires: now + 5 * 60_000 });
    return { id, value };
  }

  function takeChallenge(id, kind) {
    const entry = challenges.get(String(id ?? ''));
    challenges.delete(String(id ?? ''));
    if (!entry || entry.kind !== kind || entry.expires <= Date.now()) {
      throw new Error('that took too long, so try again');
    }
    return entry.value;
  }

  const origin = (req) => `${req.protocol}://${req.get('host')}`;

  // Off until it is switched on under Server → Biometric unlock, so nothing asks
  // for Face ID and the login box shows the password alone.
  const biometricOn = () => readConfig().biometric === true;

  app.get('/api/webauthn/available', (req, res) => {
    const enabled = biometricOn();
    res.json({ enabled, available: enabled && (readConfig().biometricDevices ?? []).length > 0 });
  });

  app.post('/api/webauthn/enable', async (req, res) => {
    const on = req.body?.on === true;
    writeConfig({ biometric: on });

    // Kept with the settings, so a deploy does not switch it back on.
    await pushSettings(client).catch(() => {});
    res.json({ enabled: on, available: on && (readConfig().biometricDevices ?? []).length > 0 });
  });

  app.post('/api/webauthn/register/options', (req, res) => {
    if (!biometricOn()) {
      res.status(400).json({ error: 'Face ID unlock is switched off in Settings. Switch it on first.' });
      return;
    }

    const devices = readConfig().biometricDevices ?? [];
    if (devices.length >= 3) {
      res.status(400).json({ error: 'Three devices are already added. Remove one first.' });
      return;
    }

    const { id, value } = challenge('register');
    res.json({
      id,
      options: registerOptions({ challenge: value, rpId: req.hostname, name: 'websteal bot' }),
    });
  });

  app.post('/api/webauthn/register', async (req, res) => {
    try {
      const value = takeChallenge(req.body?.id, 'register');
      const checked = checkRegistration({
        credential: req.body?.credential,
        challenge: value,
        origin: origin(req),
        rpId: req.hostname,
      });

      const config = readConfig();
      const label = text(req.body?.label, 40) || 'A device';
      const devices = (config.biometricDevices ?? [])
        .filter((device) => device.id !== checked.id)
        .concat({ ...checked, label, at: Date.now() })
        .slice(-3);

      writeConfig({ biometricDevices: devices });

      // Kept with the settings, so a deploy does not unregister the device.
      await pushSettings(client).catch(() => {});

      res.json({ ok: true, devices: devices.map(({ id, label, at }) => ({ id, label, at })) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/webauthn/login/options', (req, res) => {
    if (!biometricOn()) {
      res.status(400).json({ error: 'Face ID unlock is switched off in Settings.' });
      return;
    }

    const devices = readConfig().biometricDevices ?? [];
    if (!devices.length) {
      res.status(400).json({ error: 'No device has been added yet.' });
      return;
    }

    const { id, value } = challenge('login');
    res.json({
      id,
      options: loginOptions({ challenge: value, rpId: req.hostname, devices }),
    });
  });

  app.post('/api/webauthn/login', (req, res) => {
    if (!biometricOn()) {
      res.status(401).json({ error: 'Face ID unlock is switched off in Settings.' });
      return;
    }

    const now = Date.now();
    for (const [ip, entry] of attempts) {
      if (entry.expires <= now) attempts.delete(ip);
    }

    const tried = attempts.get(req.ip);
    if (tried?.count >= 5 && tried.expires > now) {
      res.status(429).json({ error: 'Too many tries. Wait 15 minutes and try again.' });
      return;
    }

    try {
      const value = takeChallenge(req.body?.id, 'login');
      const devices = readConfig().biometricDevices ?? [];
      const device = devices.find((entry) => entry.id === req.body?.credential?.id);
      if (!device) throw new Error('that device is not one of the registered ones');

      const { counter } = checkAssertion({
        credential: req.body?.credential,
        device,
        challenge: value,
        origin: origin(req),
        rpId: req.hostname,
      });

      if (counter > 0 && counter > Number(device.counter ?? 0)) {
        writeConfig({
          biometricDevices: devices.map((entry) => (entry.id === device.id ? { ...entry, counter } : entry)),
        });
      }

      attempts.delete(req.ip);
      res.json({ token: issueToken() });
    } catch (err) {
      const count = (tried?.count ?? 0) + 1;
      attempts.set(req.ip, { count, expires: now + 15 * 60_000 });
      res.status(401).json({ error: err.message });
    }
  });

  app.get('/api/webauthn/devices', (req, res) => {
    res.json({ devices: (readConfig().biometricDevices ?? []).map(({ id, label, at }) => ({ id, label, at })) });
  });

  app.post('/api/webauthn/remove', async (req, res) => {
    const devices = (readConfig().biometricDevices ?? []).filter((device) => device.id !== String(req.body?.id ?? ''));
    writeConfig({ biometricDevices: devices });
    await pushSettings(client).catch(() => {});
    res.json({ devices: devices.map(({ id, label, at }) => ({ id, label, at })) });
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
        ? `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=1494917147718&scope=bot%20applications.commands`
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

  app.post('/api/config', async (req, res) => {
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
      modPanelChannelId: text(body.modPanelChannelId, 32),
      goodbyeChannelId: text(body.goodbyeChannelId, 32),
      goodbyeMessage: text(body.goodbyeMessage, 500) || current.goodbyeMessage,
      worldWatchChannelId: text(body.worldWatchChannelId, 32),
      updatesChannelId: text(body.updatesChannelId, 32),
      ticketChannelId: text(body.ticketChannelId, 32),
      suggestChannelId: text(body.suggestChannelId, 32),
      rolesChannelId: text(body.rolesChannelId, 32),
      risingChannelId: text(body.risingChannelId, 32),
      selfRoles: Array.isArray(body.selfRoles)
        ? body.selfRoles.map((id) => text(id, 32)).filter(Boolean).slice(0, 10)
        : current.selfRoles,
      automodInvites: body.automodInvites === true,
      automodMentions: body.automodMentions === true,
      automodSpam: body.automodSpam === true,
      automodCaps: body.automodCaps === true,
    });

    // The settings are kept in the settings channel when one is set, so a
    // deploy cannot lose them; then the panels follow the channels picked.
    const kept = await pushSettings(client);
    await ensureModPanel(client).catch(() => {});
    await ensureTicketPanel(client).catch(() => {});
    await ensureRolePanel(client).catch(() => {});
    res.json({ config, kept });
  });

  // The Moderation tab: the last entries of the mod log and the open tickets.
  app.get('/api/moderation', async (req, res) => {
    const config = readConfig();
    const entries = [];

    if (config.modLogChannelId) {
      const channel = await client.channels.fetch(config.modLogChannelId).catch(() => null);
      if (channel?.isTextBased()) {
        const messages = await channel.messages.fetch({ limit: 50 }).catch(() => null);
        for (const message of messages?.values() ?? []) {
          const card = message.embeds?.[0];
          if (!card) continue;

          const named = (name) => card.fields?.find((item) => item.name === name)?.value ?? '';
          entries.push({
            at: message.createdTimestamp,
            action: card.title ?? 'Entry',
            member: named('Member') || named('Author') || '',
            reason: named('Reason'),
            matched: named('Matched'),
            by: named('By') || named('Closed by'),
            handle: named('websteal'),
            text: named('Text'),
          });
        }
      }
    }

    const tickets = [];
    if (config.ticketChannelId) {
      const channel = await client.channels.fetch(config.ticketChannelId).catch(() => null);
      if (channel) {
        const active = await channel.threads?.fetchActive().catch(() => null);
        for (const thread of active?.threads?.values() ?? []) {
          tickets.push({
            id: thread.id,
            name: thread.name,
            opened: thread.createdTimestamp,
            count: thread.messageCount ?? 0,
          });
        }
      }
    }

    res.json({ entries, tickets });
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

// The password: 0362 unless the host sets DASHBOARD_PASSWORD to something else.
function dashboardPassword() {
  return process.env.DASHBOARD_PASSWORD?.trim() || '0362';
}

function issueToken() {
  const now = Date.now();
  for (const [token, expires] of sessions) {
    if (expires <= now) sessions.delete(token);
  }

  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, now + 12 * 60 * 60_000);
  return token;
}

// A token lives on the server and in the page's memory only, so reloading the
// page loses it and the password is asked for again.
function validToken(req) {
  const token = req.get('x-dashboard-token');
  if (!token) return false;

  const expires = sessions.get(token);
  if (!expires) return false;
  if (expires <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function validHeader(req) {
  const header = req.get('x-dashboard-password');
  return typeof header === 'string' && safeEqual(header, dashboardPassword());
}

function newId() {
  return crypto.randomBytes(12).toString('hex');
}
