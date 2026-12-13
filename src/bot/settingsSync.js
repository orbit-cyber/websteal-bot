// Settings have to outlive the container: Render throws the disk away on every
// deploy and restart, which is where the dashboard's settings used to live.
// The bot keeps the whole configuration in one message of its own in Discord and
// reads it back the moment it signs in. It finds that message again by the
// marker below, so nothing has to be configured: SETTINGS_CHANNEL_ID only says
// which channel to use when you would rather pick one yourself.

import { PermissionFlagsBits } from 'discord.js';

import { adoptConfig, configJson, hasSavedFile, readConfig, writeConfig } from '../store.js';

const MARKER = 'websteal-settings-v1';

let channelId = null;
let messageId = null;

function knownChannelId() {
  return (
    process.env.SETTINGS_CHANNEL_ID?.trim() ||
    channelId ||
    readConfig().settingsChannelId ||
    readConfig().modLogChannelId ||
    readConfig().modPanelChannelId ||
    ''
  );
}

// Where the settings are kept, for the dashboard and the boot alert.
export function settingsNote() {
  const id = knownChannelId();
  return id ? `kept in <#${id}>` : 'not kept yet — the bot needs a channel it can post in';
}

async function channelFrom(id, client) {
  if (!id || !client.isReady()) return null;
  const found = await client.channels.fetch(id).catch(() => null);
  return found?.isTextBased() && found.messages ? found : null;
}

function canRead(channel, member) {
  return channel.viewable === true && channel.permissionsFor(member)?.has(PermissionFlagsBits.ReadMessageHistory) === true;
}

function canPost(channel, member) {
  return channel.viewable === true && channel.permissionsFor(member)?.has(PermissionFlagsBits.SendMessages) === true;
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

  const mine = (message) => message.author.id === client.user.id && message.content.startsWith(MARKER);
  const found = recent.find(mine);
  if (found) messageId = found.id;
  return found ?? null;
}

// Looks for the settings message in the channels the bot can read. This is how a
// fresh container finds the settings that a deploy threw away.
async function searchChannels(client) {
  for (const guild of client.guilds.cache.values()) {
    const me = guild.members.me;
    if (!me) continue;

    const channels = [...guild.channels.cache.values()]
      .filter((channel) => channel.isTextBased() && channel.messages && canRead(channel, me))
      .slice(0, 25);

    for (const channel of channels) {
      const messages = await channel.messages.fetch({ limit: 20 }).catch(() => null);
      const found = messages?.find(
        (message) => message.author.id === client.user.id && message.content.startsWith(MARKER),
      );

      if (found) {
        channelId = channel.id;
        messageId = found.id;
        return channel;
      }
    }
  }

  return null;
}

// When nothing is found anywhere the settings have never been written, so put
// them somewhere the bot may post, preferring its own and its moderators' channels.
async function createMessage(client) {
  for (const guild of client.guilds.cache.values()) {
    const me = guild.members.me;
    if (!me) continue;

    const channels = [...guild.channels.cache.values()].filter(
      (channel) => channel.isTextBased() && channel.messages && canPost(channel, me),
    );
    if (!channels.length) continue;

    const staff = channels.find((channel) => /settings|mod|bot|log|staff/i.test(channel.name));
    const target = staff ?? channels[0];

    const sent = await target.send({ content: `${MARKER}\n${configJson()}`, allowedMentions: { parse: [] } }).catch((err) => {
      console.error(`Could not write the settings to #${target.name}: ${err.message}`);
      return null;
    });

    if (sent) {
      channelId = target.id;
      messageId = sent.id;
      return target;
    }
  }

  return null;
}

async function resolve(client) {
  if (!client.isReady()) return null;

  const known = await channelFrom(knownChannelId(), client);
  if (known) return known;

  const found = await searchChannels(client);
  if (found) return found;

  return createMessage(client);
}

// Runs once when the bot signs in: takes the kept settings when this container
// has none of its own, and writes them out when Discord has nothing yet.
export async function restoreSettings(client) {
  const target = await resolve(client);
  if (!target) {
    console.warn('No channel to keep the settings in — they will not survive a restart.');
    return false;
  }

  const kept = await keptMessage(target, client);
  if (!kept) {
    const pushed = await pushSettings(client);
    if (pushed) console.log(`Keeping the settings in #${target.name ?? target.id}`);
    return pushed;
  }

  if (hasSavedFile()) return true;

  const settings = parse(kept.content);
  if (!settings) {
    console.warn('The settings message in Discord could not be read — starting from the defaults.');
    return false;
  }

  adoptConfig(settings);
  console.log(`Settings restored from #${target.name ?? target.id}`);
  return true;
}

// Writes the settings into the channel. Returns false when the bot is offline,
// has no channel it may post in, or Discord refuses the edit.
export async function pushSettings(client) {
  const target = await resolve(client);
  if (!target) return false;

  const content = `${MARKER}\n${configJson()}`;
  if (content.length > 2000) {
    console.error('The settings are too big for one Discord message.');
    return false;
  }

  try {
    const kept = await keptMessage(target, client);
    if (kept) {
      await kept.edit({ content, allowedMentions: { parse: [] } });
    } else {
      const sent = await target.send({ content, allowedMentions: { parse: [] } });
      messageId = sent.id;
    }

    if (readConfig().settingsChannelId !== target.id) writeConfig({ settingsChannelId: target.id });

    return true;
  } catch (err) {
    console.error(`Could not keep the settings in Discord: ${err.message}`);
    return false;
  }
}
