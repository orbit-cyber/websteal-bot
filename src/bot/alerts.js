// Maintenance and mod alerts. Both are off until a channel is picked on the
// dashboard; when one is, the bot reports there with the details a person needs
// to tell what happened, when, and which bot did it.

import { readConfig } from '../store.js';
import { embed } from './ui.js';

const colors = { info: 0x80c88f, warning: 0xe8b464, error: 0xe07070 };
const labels = { info: 'Notice', warning: 'Warning', error: 'Error' };

export const stamp = () => `<t:${Math.floor(Date.now() / 1000)}:f>`;

export function field(name, value, inline = true) {
  const text = String(value ?? '').slice(0, 1000);
  return { name: String(name).slice(0, 256), value: text || '—', inline };
}

function uptime(seconds) {
  const total = Math.round(Number(seconds) || 0);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  if (days) return `${days}d ${hours}h`;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

// What every alert says about the bot itself, so a report can be read months
// later without anything else.
function context(client, level) {
  return [
    field('Level', labels[level] ?? labels.info),
    field('When', stamp()),
    field('Bot', client.user ? client.user.tag : 'not signed in'),
    field('Servers', client.guilds.cache.size),
    field('Uptime', uptime(process.uptime())),
    field('Node', process.version),
    field('Host', process.env.RENDER_EXTERNAL_URL?.replace(/\/+$/, '') ?? 'local'),
  ];
}

// Posts one maintenance alert. Returns the channel it reached, or null when no
// channel is picked, the channel is gone, or Discord refuses the post.
export async function alert(client, level, title, description = '', fields = []) {
  const { alertsChannelId } = readConfig();
  if (!alertsChannelId) return null;

  const channel = await client.channels.fetch(alertsChannelId).catch(() => null);
  if (!channel?.isTextBased()) return null;

  try {
    await channel.send({
      embeds: [
        embed(`websteal bot · ${title}`, description || null, {
          color: colors[level] ?? colors.info,
          fields: [...context(client, level), ...fields].slice(0, 25),
          footer: 'websteal bot · maintenance alerts',
        }),
      ],
      allowedMentions: { parse: [] },
    });
    return channel;
  } catch (err) {
    console.error(`Could not post an alert: ${err.message}`);
    return null;
  }
}

// An alert about a failure: its message as the description, its stack as a field.
export function report(client, level, title, err, fields = []) {
  const message = String(err?.message ?? err ?? 'No message given.');
  return alert(client, level, title, message.slice(0, 1500), [
    field('Details', String(err?.stack ?? message), false),
    ...fields,
  ]).catch(() => {});
}

// One card per message moderation removed: who wrote it, where, why, and the text.
export async function modLog(client, { message, reason, matched }) {
  const { modLogChannelId } = readConfig();
  if (!modLogChannelId) return null;

  const channel = await client.channels.fetch(modLogChannelId).catch(() => null);
  if (!channel?.isTextBased()) return null;

  const text =
    String(message.content ?? '').slice(0, 1000) ||
    (message.attachments?.size ? `*${message.attachments.size} attachment(s), no text*` : '*no text*');

  try {
    await channel.send({
      embeds: [
        embed('websteal bot · Message removed', `Removed in <#${message.channelId}>.`, {
          color: colors.warning,
          fields: [
            field('Author', `${message.author.tag} (${message.author.id})`),
            field('When', stamp()),
            field('Reason', reason),
            field('Matched', matched || '—'),
            field('Text', text, false),
          ],
          footer: 'websteal bot · mod alerts',
        }),
      ],
      allowedMentions: { parse: [] },
    });
    return channel;
  } catch (err) {
    console.error(`Could not post a mod alert: ${err.message}`);
    return null;
  }
}
