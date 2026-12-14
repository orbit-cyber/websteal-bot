// Small JSON store for the settings the dashboard edits and the bot reads.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'data', 'config.json');

// Hosts that throw the disk away on restart (Render's free plan) can set these
// as environment variables instead; whatever is saved in the dashboard wins.
export const defaults = {
  welcomeChannelId: process.env.WELCOME_CHANNEL_ID?.trim() ?? '',
  welcomeMessage:
    process.env.WELCOME_MESSAGE?.trim() ||
    'Welcome {user} — you are member #{count} of the websteal server. Play something at {site}.',
  leaderboardChannelId: process.env.LEADERBOARD_CHANNEL_ID?.trim() ?? '',
  leaderboardBoard: 'richest',
  leaderboardIntervalHours: 24,
  monthlyChannelId: '',
  automationChannelId: '',
  automationMessage: '',
  automationIntervalHours: 24,
  moderationEnabled: false,
  moderationBlockLinks: false,
  moderationBlockedWords: '',
  alertsChannelId: '',
  modLogChannelId: '',
  modPanelChannelId: '',
  modPanelMessageId: '',
  settingsChannelId: '',
  goodbyeChannelId: '',
  goodbyeMessage:
    process.env.GOODBYE_MESSAGE?.trim() || '{name} left the server. See you at {site}.',
  worldWatchChannelId: '',
  lastTopWorldId: '',
  updatesChannelId: '',
  lastAnnouncedVersion: '',
  ticketChannelId: '',
  ticketPanelMessageId: '',
  suggestChannelId: '',
  rolesChannelId: '',
  rolesPanelMessageId: '',
  selfRoles: [],
  risingChannelId: '',
  risingSnapshot: [],
  risingAt: 0,
  automodInvites: false,
  automodMentions: false,
  automodSpam: false,
  automodCaps: false,
  biometric: false,
  biometricDevices: [],
};

let cache = null;

export function readConfig() {
  if (cache) return cache;

  try {
    cache = { ...defaults, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    cache = { ...defaults };
  }
  return cache;
}

function save() {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(cache, null, 2)}\n`);
}

export function writeConfig(patch) {
  cache = { ...readConfig(), ...patch };
  save();
  return cache;
}

// Hosts that throw the disk away on every deploy (Render's free plan) keep the
// settings in a Discord channel instead; see src/bot/settingsSync.js. There the
// file is only a cache, and these two functions move the settings in and out.
export function configJson() {
  return JSON.stringify(readConfig());
}

export function adoptConfig(kept) {
  cache = { ...defaults, ...kept };
  save();
  return cache;
}

// Whether this container had settings of its own before it started. A fresh
// deploy has none, so the settings kept in Discord are the ones that count.
export function hasSavedFile() {
  try {
    return fs.statSync(file).size > 2;
  } catch {
    return false;
  }
}
