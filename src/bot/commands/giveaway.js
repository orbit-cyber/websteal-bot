import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { embed } from '../ui.js';

// Giveaways live in memory too: a restart before the draw means no draw.
const giveaways = new Map();

function card(giveaway) {
  const ended = giveaway.ended;
  const lines = [
    `Prize: **${giveaway.prize}**`,
    ended ? 'This giveaway has ended.' : `Ends <t:${Math.floor(giveaway.endsAt / 1000)}:R>`,
    `${giveaway.entries.size} entr${giveaway.entries.size === 1 ? 'y' : 'ies'} · ${giveaway.winners} winner${giveaway.winners === 1 ? '' : 's'}`,
    ended && giveaway.drawn?.length ? `Won by ${giveaway.drawn.map((id) => `<@${id}>`).join(', ')}` : '',
  ];

  return embed('Giveaway', lines.filter(Boolean).join('\n'));
}

function buttons(ended) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('giveaway:enter')
        .setLabel(ended ? 'Closed' : 'Enter the draw')
        .setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Success)
        .setDisabled(ended),
    ),
  ];
}

export const data = new SlashCommandBuilder()
  .setName('giveaway')
  .setDescription('Run a giveaway with a button to enter')
  .addStringOption((option) =>
    option.setName('prize').setDescription('what is being given away').setRequired(true).setMaxLength(120),
  )
  .addIntegerOption((option) =>
    option.setName('minutes').setDescription('how long it runs (default 60)').setMinValue(1).setMaxValue(10_080),
  )
  .addIntegerOption((option) =>
    option.setName('winners').setDescription('how many winners (default 1)').setMinValue(1).setMaxValue(10),
  );

export async function execute(interaction) {
  const prize = interaction.options.getString('prize', true);
  const minutes = interaction.options.getInteger('minutes') ?? 60;
  const winners = interaction.options.getInteger('winners') ?? 1;

  const giveaway = {
    prize,
    winners,
    endsAt: Date.now() + minutes * 60_000,
    entries: new Set(),
    channelId: interaction.channelId,
    ended: false,
    drawn: [],
  };

  const message = await interaction.reply({
    embeds: [card(giveaway)],
    components: buttons(false),
    fetchReply: true,
  });

  giveaways.set(message.id, giveaway);

  const timer = setTimeout(() => endGiveaway(interaction.client, message.id).catch(() => {}), minutes * 60_000);
  timer.unref?.();
}

async function endGiveaway(client, messageId) {
  const giveaway = giveaways.get(messageId);
  if (!giveaway || giveaway.ended) return;
  giveaway.ended = true;

  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
  if (!channel?.isTextBased()) {
    giveaways.delete(messageId);
    return;
  }

  const people = [...giveaway.entries];
  while (giveaway.drawn.length < Math.min(giveaway.winners, people.length)) {
    giveaway.drawn.push(people.splice(Math.floor(Math.random() * people.length), 1)[0]);
  }

  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (message) await message.edit({ embeds: [card(giveaway)], components: buttons(true) }).catch(() => {});

  const say = giveaway.drawn.length
    ? `${giveaway.drawn.map((id) => `<@${id}>`).join(', ')} won **${giveaway.prize}**!`
    : `Nobody entered, so the draw for **${giveaway.prize}** had no winner.`;

  await channel
    .send({ content: say, allowedMentions: { users: giveaway.drawn }, reply: { messageReference: message ?? undefined, failIfNotExists: false } })
    .catch(() => {});

  giveaways.delete(messageId);
}

export async function handleGiveaway(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith('giveaway:')) return false;

  const giveaway = giveaways.get(interaction.message.id);
  if (!giveaway || giveaway.ended) {
    await interaction.reply({ content: 'That giveaway has ended.', flags: MessageFlags.Ephemeral });
    return true;
  }

  const joined = !giveaway.entries.has(interaction.user.id);
  if (joined) giveaway.entries.add(interaction.user.id);
  else giveaway.entries.delete(interaction.user.id);

  await interaction.reply({
    content: joined
      ? `You are in the draw for **${giveaway.prize}**. Tap again to leave it.`
      : `You left the draw for **${giveaway.prize}**.`,
    flags: MessageFlags.Ephemeral,
  });

  await interaction.message.edit({ embeds: [card(giveaway)] }).catch(() => {});
  return true;
}
