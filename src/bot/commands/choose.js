import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('choose')
  .setDescription('Pick one of the things you list')
  .addStringOption((option) =>
    option.setName('options').setDescription('separate them with commas').setRequired(true).setMaxLength(400),
  );

export async function execute(interaction) {
  const choices = interaction.options
    .getString('options', true)
    .split(',')
    .map((choice) => choice.trim())
    .filter(Boolean);

  if (choices.length < 2) {
    await interaction.reply({ content: 'Give me two things to choose between, separated by a comma.', flags: 64 });
    return;
  }

  const pick = choices[Math.floor(Math.random() * choices.length)];
  await interaction.reply({ content: `**${pick.slice(0, 200)}**`, allowedMentions: { parse: [] } });
}
