import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('roll')
  .setDescription('Roll dice, in the usual 2d6 form')
  .addStringOption((option) =>
    option.setName('dice').setDescription('how many and how big, e.g. 2d6 (default)').setRequired(false).setMaxLength(12),
  );

export async function execute(interaction) {
  const asked = (interaction.options.getString('dice') ?? '2d6').trim().toLowerCase();
  const match = asked.match(/^(\d{1,2})?d(\d{1,4})$/);

  if (!match) {
    await interaction.reply({ content: 'That is not a dice roll. Try `2d6`, `1d20` or `3d8`.', flags: 64 });
    return;
  }

  const count = Math.min(20, Math.max(1, Number(match[1] ?? 1)));
  const sides = Math.min(1000, Math.max(2, Number(match[2])));

  const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
  const total = rolls.reduce((sum, roll) => sum + roll, 0);

  await interaction.reply({
    content:
      count === 1
        ? `You rolled **${total}** on a d${sides}.`
        : `${count}d${sides}: ${rolls.join(' + ')} = **${total}**`,
  });
}
