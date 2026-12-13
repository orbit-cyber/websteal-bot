// Settings have to outlive the container: Render throws the disk away on every
// deploy and restart, which is where the dashboard's settings used to live.
// When SETTINGS_CHANNEL_ID names a private channel, the bot keeps the whole
// configuration in one message there — its own message, edited in place — and
// reads it back the moment it signs in.

import { adoptConfig, configJson, hasSavedFile } from '../store.js';

const MARKER = 'websteal-settings-v1';

let messageId = null;

export function settingsPersistence() {
  return process.env.SETTINGS_CHANNEL_ID?.trim() ? 'channel' : 'none';
}

async function settingsChannel(client) {
  if (!settingsPersistence() || !client.isReady()) return null;

  const channel = await client.channels.fetch(process.env.SETTINGS_CHANNEL_ID.trim()).catch(() => null);
  return channel?.isTextBased() && channel.messages ? channel : null;
}

function parse(content) {
  const body = String(content ?? '').slice(MARKER.length).trim();
  try {
    const kept = JSON.parse(body);
    return kept && typeof kept === 'object' ? kept : null;
  } catch {
    return null;
  }
}

async function keptMessage(channel, client) {
  if (messageId) {
    const known = await channel.messages.fetch(messageId).catch(() => null);
    if (known) return known;
    messageId = null;
  }

  const recent = await channel.messages.fetch({ limit: 50 }).catch(() => null);
  if (!recent) return null;

  const found = recent.find((message) => message.author.id === client.user.id && message.content.startsWith(MARKER));
  if (found) messageId = found.id;
  return found ?? null;
}

// Runs once when the bot signs in: takes the kept settings when this container
// has none of its own, and writes them out when the channel has nothing yet.
export async function restoreSettings(client) {
  const channel = await settingsChannel(client);
  if (!channel) return false;

  const kept = await keptMessage(channel, client);
  if (!kept) {
    const pushed = await pushSettings(client);
    if (pushed) console.log(`Keeping the settings in #${channel.name ?? channel.id}`);
    return pushed;
  }

  if (hasSavedFile()) return true;

  const settings = parse(kept.content);
  if (!settings) {
    console.warn('The settings message in Discord could not be read — starting from the defaults.');
    return false;
  }

  adoptConfig(settings);
  console.log(`Settings restored from #${channel.name ?? channel.id}`);
  return true;
}

// Writes the settings into the channel. Returns false when no channel is set,
// the channel is gone, or Discord refuses the edit.
export async function pushSettings(client) {
  const channel = await settingsChannel(client);
  if (!channel) return false;

  const content = `${MARKER}\n${configJson()}`;
  if (content.length > 2000) {
    console.error('The settings are too big for one Discord message.');
    return false;
  }

  try {
    const kept = await keptMessage(channel, client);
    if (kept) await kept.edit({ content, allowedMentions: { parse: [] } });
    else {
      const sent = await channel.send({ content, allowedMentions: { parse: [] } });
      messageId = sent.id;
    }
    return true;
  } catch (err) {
    console.error(`Could not keep the settings in Discord: ${err.message}`);
    return false;
  }
}
