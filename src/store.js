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

export function writeConfig(patch) {
  cache = { ...readConfig(), ...patch };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(cache, null, 2)}\n`);
  return cache;
}
