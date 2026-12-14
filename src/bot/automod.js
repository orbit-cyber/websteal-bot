// The message rules moderation applies, kept apart from the bot so the panel's
// settings can turn each one on and off. Every rule answers with a reason and
// what matched, which is exactly what the mod log card shows.

import { clip } from './ui.js';

// The last message per member and channel, for the repeat rule.
const recent = new Map();

function shouty(text) {
  const letters = text.replace(/[^a-z]/gi, '');
  if (letters.length < 12) return false;
  const capitals = text.replace(/[^A-Z]/g, '').length;
  return capitals / letters.length > 0.7;
}

function repeated(message) {
  const key = `${message.author.id}:${message.channelId}`;
  const body = String(message.content ?? '').trim().toLowerCase();
  const now = Date.now();
  const last = recent.get(key);

  if (!last || last.body !== body || now - last.at > 10_000) {
    recent.set(key, { body, count: 1, at: now });
    if (recent.size > 500) recent.delete(recent.keys().next().value);
    return false;
  }

  last.count += 1;
  last.at = now;
  return last.count >= 3;
}

export function checkMessage(message, config) {
  const content = String(message.content ?? '');
  const lower = content.toLowerCase();

  const link = content.match(/(?:https?:\/\/|www\.)\S+/i)?.[0];
  const invite = content.match(/discord(?:\.gg|(?:app)?\.com\/invite)\/\S+/i)?.[0];
  const word = String(config.moderationBlockedWords || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .find((entry) => lower.includes(entry));

  if (config.moderationBlockLinks && link) return { reason: 'A link in the message', matched: clip(link, 100) };
  if (config.automodInvites && invite) return { reason: 'A Discord invite', matched: clip(invite, 100) };
  if (word) return { reason: 'A blocked phrase', matched: `“${clip(word, 60)}”` };

  const mentions = Math.max(
    message.mentions?.users?.size ?? 0,
    (content.match(/<@!?\d+>/g) ?? []).length,
  );
  if (config.automodMentions && mentions > 5) {
    return { reason: 'Too many mentions in one message', matched: `${mentions} mentions` };
  }

  if (config.automodCaps && shouty(content)) {
    return { reason: 'Mostly capital letters', matched: clip(content, 100) };
  }

  if (config.automodSpam && repeated(message)) {
    return { reason: 'The same message three times', matched: clip(content, 100) };
  }

  return null;
}
