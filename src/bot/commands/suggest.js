import { MessageFlags, SlashCommandBuilder } from 'discord.js';

import { postSuggestion, suggestionsChannel } from '../suggestions.js';

export const data = new SlashCommandBuilder()
  .setName('suggest')
  .setDescription('Put an idea to the server, with votes and a thread')
  .addStringOption((option) =>
    option.setName('idea').setDescription('what you would like to see').setRequired(true).setMaxLength(1000),
  );

export async function execute(interaction) {
  const idea = interaction.options.getString('idea', true).trim();
  const channelId = suggestionsChannel();

  if (!channelId) {
    await interaction.reply({
      content: 'No suggestions channel is set yet. A manager can pick one under Server on the dashboard.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) {
    await interaction.reply({ content: 'The suggestions channel is gone. A manager can pick a new one.', flags: MessageFlags.Ephemeral });
    return;
  }

  await postSuggestion(channel, idea, interaction.user);

  await interaction.reply({
    content: `Posted in <#${channelId}>. Vote with the reactions there, and talk it over in its thread.`,
    flags: MessageFlags.Ephemeral,
  });
}
