import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { clip, embed } from '../ui.js';

// Polls live in memory: a restart empties the tally, and the buttons say so.
const polls = new Map();

function tally(options, votes) {
  const counts = options.map(() => 0);
  for (const choice of votes.values()) counts[choice] = (counts[choice] ?? 0) + 1;
  return counts;
}

function card(question, options, votes) {
  const counts = tally(options, votes);
  const total = votes.size;
  const lines = options.map((option, index) => {
    const share = total ? Math.round((counts[index] / total) * 100) : 0;
    return `**${option}** — ${counts[index]} vote${counts[index] === 1 ? '' : 's'} (${share}%)`;
  });

  return embed(
    question,
    `${lines.join('\n')}\n\n${total} vote${total === 1 ? '' : 's'}. Tap an option to vote, tap it again to take your vote back.`,
  );
}

function buttons(options) {
  const row = new ActionRowBuilder().addComponents(
    ...options.map((option, index) =>
      new ButtonBuilder().setCustomId(`poll:${index}`).setLabel(clip(option, 80)).setStyle(ButtonStyle.Secondary),
    ),
  );
  return [row];
}

export const data = new SlashCommandBuilder()
  .setName('poll')
  .setDescription('Ask the server a question and let them vote with buttons')
  .addStringOption((option) =>
    option.setName('question').setDescription('what to ask').setRequired(true).setMaxLength(200),
  )
  .addStringOption((option) =>
    option.setName('first').setDescription('first choice').setRequired(true).setMaxLength(80),
  )
  .addStringOption((option) =>
    option.setName('second').setDescription('second choice').setRequired(true).setMaxLength(80),
  )
  .addStringOption((option) =>
    option.setName('third').setDescription('third choice').setRequired(false).setMaxLength(80),
  )
  .addStringOption((option) =>
    option.setName('fourth').setDescription('fourth choice').setRequired(false).setMaxLength(80),
  );

export async function execute(interaction) {
  const question = interaction.options.getString('question', true);
  const options = ['first', 'second', 'third', 'fourth']
    .map((name) => interaction.options.getString(name))
    .filter(Boolean);

  const message = await interaction.reply({
    embeds: [card(question, options, new Map())],
    components: buttons(options),
    fetchReply: true,
  });

  polls.set(message.id, { question, options, votes: new Map() });
}

export async function handlePoll(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith('poll:')) return false;

  const poll = polls.get(interaction.message.id);
  if (!poll) {
    await interaction.reply({
      content: 'That poll was made before the bot restarted, so its votes are gone. Start a new one with /poll.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const choice = Number(interaction.customId.slice('poll:'.length));
  if (!Number.isInteger(choice) || choice < 0 || choice >= poll.options.length) return true;

  if (poll.votes.get(interaction.user.id) === choice) poll.votes.delete(interaction.user.id);
  else poll.votes.set(interaction.user.id, choice);

  await interaction.update({ embeds: [card(poll.question, poll.options, poll.votes)] });
  return true;
}
