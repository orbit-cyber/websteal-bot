import { SlashCommandBuilder } from 'discord.js';

import { getTop, links } from '../../websteal.js';
import { buttonRows, embed, linkButton } from '../ui.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const data = new SlashCommandBuilder()
  .setName('random')
  .setDescription('Drop into a random websteal world');

export async function execute(interaction) {
  await interaction.deferReply();

  const top = await getTop();
  if (!top.worlds.length) {
    await interaction.editReply({ content: 'websteal has no worlds listed right now.' });
    return;
  }

  const place = Math.floor(Math.random() * top.worlds.length);
  const world = top.worlds[place];

  await interaction.editReply({
    embeds: [
      embed(
        world.title,
        `By **${world.author}** · ${number(world.plays)} plays · #${place + 1} on the most played list.`,
      ),
    ],
    components: buttonRows([
      linkButton('Play this world', links.world(world.id)),
      linkButton('More worlds', links.discover),
    ]),
  });
}
