import { SlashCommandBuilder } from 'discord.js';

import { getTop, links } from '../../websteal.js';
import { buttonRows, clip, embed, linkButton } from '../ui.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const data = new SlashCommandBuilder()
  .setName('world')
  .setDescription('Find a world on websteal by name')
  .addStringOption((option) =>
    option.setName('name').setDescription('part of the world title').setRequired(true).setMaxLength(60),
  );

export async function execute(interaction) {
  const query = interaction.options.getString('name', true).trim();
  await interaction.deferReply();

  const top = await getTop();
  const matches = top.worlds
    .filter((world) => String(world.title).toLowerCase().includes(query.toLowerCase()))
    .slice(0, 5);

  if (!matches.length) {
    await interaction.editReply({
      content: `Nothing called “${query}” among the ${top.worlds.length} most played worlds. The full list is on websteal.`,
      components: buttonRows([linkButton('All worlds', links.discover)]),
    });
    return;
  }

  const lines = matches.map(
    (world, index) =>
      `**${index + 1}. [${world.title}](${links.world(world.id)})** by ${world.author} — ${number(world.plays)} plays`,
  );

  await interaction.editReply({
    embeds: [embed(`Worlds matching “${query}”`, lines.join('\n'))],
    components: buttonRows([
      ...matches.map((world) => linkButton(`Play ${clip(world.title, 60)}`, links.world(world.id))),
      linkButton('All worlds', links.discover),
    ]),
  });
}
