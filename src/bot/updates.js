// The update notes. CHANGELOG.md ships with the image, so the bot can tell which
// version it is running and post what changed in the channel you picked — once
// per version, because the last announced version is kept with the settings.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readConfig, writeConfig } from '../store.js';
import { pushSettings } from './settingsSync.js';
import { embed } from './ui.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const file = path.join(root, 'CHANGELOG.md');

// "## 1.1.0 — some day" then a list; the newest entry comes first.
export function changelog() {
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }

  return raw
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [heading, ...rest] = block.split('\n');
      const [version, ...when] = heading.split('—').map((part) => part.trim());
      const notes = rest
        .map((line) => line.trim())
        .filter((line) => line.startsWith('- '))
        .map((line) => line.slice(2).trim());

      return { version: version || 'unreleased', when: when.join(' — '), notes };
    })
    .filter((entry) => entry.notes.length);
}

export function updateCard(entry) {
  const body = entry.notes.map((note) => `• ${note}`).join('\n');
  return embed(`Update ${entry.version}`, entry.when ? `${body}\n\n_${entry.when}_` : body);
}

export async function announceUpdate(client) {
  const [latest] = changelog();
  const config = readConfig();

  if (!latest || !config.updatesChannelId || !client.isReady()) return false;
  if (latest.version === config.lastAnnouncedVersion) return false;

  const channel = await client.channels.fetch(config.updatesChannelId).catch(() => null);
  if (!channel?.isTextBased()) return false;

  try {
    await channel.send({ embeds: [updateCard(latest)], allowedMentions: { parse: [] } });
    writeConfig({ lastAnnouncedVersion: latest.version });
    await pushSettings(client);
    console.log(`Announced update ${latest.version} in #${channel.name ?? channel.id}`);
    return true;
  } catch (err) {
    console.error(`Could not announce the update: ${err.message}`);
    return false;
  }
}
