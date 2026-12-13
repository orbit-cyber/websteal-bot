import { SlashCommandBuilder } from 'discord.js';

import { changelog, updateCard } from '../updates.js';

export const data = new SlashCommandBuilder()
  .setName('changelog')
  .setDescription('What the last few updates to this bot brought');

export async function execute(interaction) {
  const entries = changelog().slice(0, 3);
  if (!entries.length) {
    await interaction.reply({ content: 'There are no update notes in this copy of the bot.' });
    return;
  }

  await interaction.reply({ embeds: entries.map((entry) => updateCard(entry)) });
}
