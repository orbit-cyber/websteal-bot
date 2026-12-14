import { SlashCommandBuilder } from 'discord.js';

import { readConfig } from '../../store.js';
import { getTop, links } from '../../websteal.js';
import { buttonRows, embed, linkButton } from '../ui.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const data = new SlashCommandBuilder()
  .setName('rising')
  .setDescription('Who gained the most bux since the last daily check');

export async function execute(interaction) {
  await interaction.deferReply();

  const config = readConfig();
  const snapshot = parse(config.richestSnapshot ?? []);
  const top = await getTop();

  if (!snapshot.size) {
    await interaction.editReply({
      content: 'There is no figure from yesterday yet. The bot starts keeping one after its next daily check, then this works.',
      components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
    });
    return;
  }

  const movers = top.richest
    .map((entry) => {
      const before = snapshot.get(String(entry.handle).toLowerCase());
      return { entry, gain: before === undefined ? null : Number(entry.value) - before };
    })
    .filter((row) => row.gain !== null && row.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 5);

  const brandNew = top.richest.filter((entry) => !snapshot.has(String(entry.handle).toLowerCase())).slice(0, 5);

  if (!movers.length && !brandNew.length) {
    await interaction.editReply({
      content: 'Nobody on the richest board has gained bux since the last check.',
      components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
    });
    return;
  }

  const lines = movers.map(
    (row, index) => `**${index + 1}.** ${row.entry.name} (@${row.entry.handle}) — +${number(row.gain)} bux`,
  );

  if (brandNew.length) {
    lines.push('', `New on the board: ${brandNew.map((entry) => `@${entry.handle}`).join(', ')}`);
  }

  await interaction.editReply({
    embeds: [embed('Rising on websteal', `${lines.join('\n')}\n\n_Since the last daily check._`)],
    components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
  });
}

// The snapshot is a small array of "handle:value" strings, which is all the room
// the settings message has for it.
export function parse(list) {
  const map = new Map();
  for (const item of list ?? []) {
    const [handle, value] = String(item).split(':');
    if (handle && Number.isFinite(Number(value))) map.set(String(handle).toLowerCase(), Number(value));
  }
  return map;
}

export function snapshotOf(top) {
  return top.richest.slice(0, 8).map((entry) => `${entry.handle}:${Number(entry.value) || 0}`);
}
