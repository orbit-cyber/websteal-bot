import { SlashCommandBuilder } from 'discord.js';

import { getTop, links } from '../../websteal.js';
import { buttonRows, clip, embed, linkButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('discover')
  .setDescription('The most played worlds on websteal right now');

export async function execute(interaction) {
  await interaction.deferReply();

  const top = await getTop();
  const worlds = top.worlds.slice(0, 5);

  if (!worlds.length) {
    await interaction.editReply({ content: 'websteal has no worlds listed right now.' });
    return;
  }

  const lines = worlds.map(
    (world, index) =>
      `**${index + 1}. [${world.title}](${links.world(world.id)})** by ${world.author} — ${Number(world.plays ?? 0)} plays`,
  );

  await interaction.editReply({
    embeds: [embed('Discover on websteal', `${lines.join('\n')}\n\nTap a world to play it in the browser.`)],
    components: buttonRows([
      ...worlds.map((world) => linkButton(`Play ${clip(world.title, 60)}`, links.world(world.id))),
      linkButton('More worlds', links.discover),
    ]),
  });
}
