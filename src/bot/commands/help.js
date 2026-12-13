import { SlashCommandBuilder } from 'discord.js';

import { links } from '../../websteal.js';
import { buttonRows, embed, linkButton, openSiteButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('What this bot can do');

export async function execute(interaction) {
  const lines = [...interaction.client.commands.values()].map(
    (command) => `**/${command.data.name}** — ${command.data.description}`,
  );

  await interaction.reply({
    embeds: [embed('websteal bot', `${lines.join('\n')}\n\nWorlds and players come live from websteal.top.`)],
    components: buttonRows([
      openSiteButton(),
      linkButton('Arcade', links.arcade),
      linkButton('Leaderboards', links.leaderboards),
    ]),
  });
}
