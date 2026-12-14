import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder().setName('coinflip').setDescription('Heads or tails');

export async function execute(interaction) {
  const side = Math.random() < 0.5 ? 'Heads' : 'Tails';
  await interaction.reply({ content: `**${side}.**` });
}
