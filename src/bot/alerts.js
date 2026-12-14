// Status and moderation cards. The status channel can be public, so a card says
// what happened in words any member can read: no stacks, no versions, no host
// names. The technical detail goes to the server log instead.

import { readConfig } from '../store.js';
import { embed } from './ui.js';

const colors = { info: 0x37d08a, warning: 0xe8b464, error: 0xe07070 };

export const stamp = () => `<t:${Math.floor(Date.now() / 1000)}:f>`;

// "3 minutes ago" — reads well in a public channel and never goes stale.
export const ago = () => `<t:${Math.floor(Date.now() / 1000)}:R>`;

export function field(name, value, inline = true) {
  const text = String(value ?? '').slice(0, 1000);
  return { name: String(name).slice(0, 256), value: text || '—', inline };
}

function tidy(text, max = 300) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

// Posts one status card. Returns the channel it reached, or null when no channel
// is picked, the channel is gone, or Discord refuses the post.
export async function alert(client, level, title, description = '', fields = []) {
  const { alertsChannelId } = readConfig();
  if (!alertsChannelId) return null;

  const channel = await client.channels.fetch(alertsChannelId).catch(() => null);
  if (!channel?.isTextBased()) return null;

  try {
    await channel.send({
      embeds: [
        embed(title, description || null, {
          color: colors[level] ?? colors.info,
          fields: [field('When', ago(), true), ...fields].slice(0, 25),
          footer: 'websteal bot · status',
        }),
      ],
      allowedMentions: { parse: [] },
    });
    return channel;
  } catch (err) {
    console.error(`Could not post a status card: ${err.message}`);
    return null;
  }
}

// A failure: the log keeps the stack, the channel gets one readable sentence.
export function report(client, level, title, err, fields = []) {
  const full = String(err?.stack ?? err?.message ?? err ?? 'No details.');
  console.error(`[${title}] ${full}`);

  const said = tidy(err?.message ?? err ?? 'Something went wrong.');
  const description =
    level === 'error'
      ? `Something went wrong: ${said}. The bot is still running, and the details are in its log.`
      : `Something did not work: ${said}. It is tried again on its own.`;

  return alert(client, level, title, description, fields).catch(() => {});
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
        embed('Message removed', `Removed in <#${message.channelId}>.`, {
          color: colors.warning,
          fields: [
            field('Member', `${message.author.tag}`),
            field('When', stamp()),
            field('Reason', reason),
            field('Matched', matched || '—'),
            field('Text', text, false),
          ],
          footer: 'websteal bot · moderation',
        }),
      ],
      allowedMentions: { parse: [] },
    });
    return channel;
  } catch (err) {
    console.error(`Could not post a moderation card: ${err.message}`);
    return null;
  }
}
