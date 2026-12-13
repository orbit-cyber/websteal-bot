import { SlashCommandBuilder } from 'discord.js';

import { getTop, links } from '../../websteal.js';
import { boards, boardText } from '../boards.js';
import { buttonRows, embed, linkButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('top')
  .setDescription('Live websteal leaderboards')
  .addStringOption((option) =>
    option
      .setName('board')
      .setDescription('Which board to show (default: richest)')
      .setRequired(false)
      .addChoices(
        ...Object.entries(boards).map(([value, board]) => ({ name: `${board.name} — ${board.blurb}`, value })),
      ),
  );

export async function execute(interaction) {
  const key = interaction.options.getString('board') ?? 'richest';
  await interaction.deferReply();

  const top = await getTop();

  await interaction.editReply({
    embeds: [embed(`websteal · ${boards[key].name}`, boardText(top, key, 10))],
    components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
  });
}
