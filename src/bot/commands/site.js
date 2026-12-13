import { SlashCommandBuilder } from 'discord.js';

import { links } from '../../websteal.js';
import { buttonRows, embed, linkButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('site')
  .setDescription('Links into websteal.top');

export async function execute(interaction) {
  await interaction.reply({
    embeds: [
      embed('websteal.top', 'Play worlds, build your own, change your avatar and play the arcade — all in the browser, no download.'),
    ],
    components: buttonRows([
      linkButton('Discover', links.discover),
      linkButton('Rising', links.rising),
      linkButton('Leaderboards', links.leaderboards),
      linkButton('Create', links.create),
      linkButton('Avatar', links.avatar),
      linkButton('Arcade', links.arcade),
      linkButton('Bux', links.bux),
      linkButton('Friends', links.friends),
    ]),
  });
}
