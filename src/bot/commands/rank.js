import { SlashCommandBuilder } from 'discord.js';

import { getTop, links } from '../../websteal.js';
import { boards } from '../boards.js';
import { buttonRows, embed, linkButton } from '../ui.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const data = new SlashCommandBuilder()
  .setName('rank')
  .setDescription('Where a player sits on a websteal leaderboard')
  .addStringOption((option) =>
    option.setName('handle').setDescription('websteal username, e.g. marc').setRequired(true).setMaxLength(40),
  )
  .addStringOption((option) =>
    option
      .setName('board')
      .setDescription('Which board (default: richest)')
      .setRequired(false)
      .addChoices(
        { name: 'Richest — most bux', value: 'richest' },
        { name: 'Longest — most time played', value: 'longest' },
      ),
  );

export async function execute(interaction) {
  const handle = interaction.options.getString('handle', true).trim().replace(/^@/, '');
  const key = interaction.options.getString('board') === 'longest' ? 'longest' : 'richest';
  await interaction.deferReply();

  const top = await getTop();
  const list = boards[key].pick(top);

  if (!list.length) {
    await interaction.editReply({
      content: `websteal has nothing on the ${boards[key].name.toLowerCase()} board right now.`,
      components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
    });
    return;
  }

  const place = list.findIndex((entry) => String(entry.handle).toLowerCase() === handle.toLowerCase());
  if (place === -1) {
    await interaction.editReply({
      content: `\`${handle}\` is not on the ${boards[key].name.toLowerCase()} board — it only lists the top ${list.length}.`,
      components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
    });
    return;
  }

  const entry = list[place];
  const above = place > 0 ? list[place - 1] : null;

  const card = embed(`${entry.name} on ${boards[key].name}`).addFields(
    { name: 'Place', value: `#${place + 1} of ${list.length}`, inline: true },
    { name: key === 'richest' ? 'Bux' : 'Time', value: number(entry.value), inline: true },
    { name: 'Handle', value: `@${entry.handle}`, inline: true },
    {
      name: 'Ahead of them',
      value: above ? `${above.name} (@${above.handle}) — ${number(above.value)}` : 'Nobody: they are first.',
      inline: false,
    },
  );

  await interaction.editReply({
    embeds: [card],
    components: buttonRows([linkButton(`@${entry.handle} on websteal`, links.profile(entry.handle))]),
  });
}
