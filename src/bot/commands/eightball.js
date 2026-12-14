import { SlashCommandBuilder } from 'discord.js';

const answers = [
  'Yes, without a doubt.',
  'It looks that way.',
  'Most likely.',
  'Ask again in a little while.',
  'I would not count on it.',
  'No.',
  'Very doubtful.',
  'The signs point to no.',
];

export const data = new SlashCommandBuilder()
  .setName('eightball')
  .setDescription('Ask the magic 8-ball a question')
  .addStringOption((option) =>
    option.setName('question').setDescription('what you want to know').setRequired(true).setMaxLength(200),
  );

export async function execute(interaction) {
  const question = interaction.options.getString('question', true).trim();
  const answer = answers[Math.floor(Math.random() * answers.length)];

  await interaction.reply({ content: `**${question}**\n${answer}`, allowedMentions: { parse: [] } });
}
