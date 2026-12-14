// Suggestions: an idea in a channel, votes as real Discord reactions (so they
// survive restarts with nothing stored), a thread for the discussion, and staff
// buttons to accept or decline.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits } from 'discord.js';

import { readConfig } from '../store.js';
import { clip, embed } from './ui.js';

export function suggestionCard(idea, author) {
  return embed('Suggestion', idea).addFields({ name: 'From', value: author, inline: true });
}

export function decisionButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('suggest:accept').setLabel('Accept').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('suggest:decline').setLabel('Decline').setStyle(ButtonStyle.Danger),
    ),
  ];
}

export async function postSuggestion(channel, idea, user) {
  const message = await channel.send({
    embeds: [suggestionCard(idea, `${user.tag}`)],
    components: decisionButtons(),
    allowedMentions: { parse: [] },
  });

  await message.react('👍').catch(() => {});
  await message.react('👎').catch(() => {});

  await message
    .startThread({
      name: clip(idea.replace(/\s+/g, ' '), 90) || 'Suggestion',
      autoArchiveDuration: 1440,
      reason: `Suggestion from ${user.tag}`,
    })
    .catch(() => {});

  return message;
}

export async function handleSuggestions(interaction) {
  if (!interaction.isButton()) return false;
  if (!['suggest:accept', 'suggest:decline'].includes(interaction.customId)) return false;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: 'Only a manager can decide a suggestion.', flags: MessageFlags.Ephemeral });
    return true;
  }

  const accepted = interaction.customId === 'suggest:accept';
  const original = interaction.message.embeds[0];
  const body = original?.description ?? '';
  const from = original?.fields?.find((field) => field.name === 'From')?.value ?? 'someone';

  const card = embed('Suggestion', body, {
    color: accepted ? 0x37d08a : 0xe07070,
    footer: accepted ? `Accepted by ${interaction.user.tag}` : `Declined by ${interaction.user.tag}`,
  }).addFields({ name: 'From', value: from, inline: true });

  await interaction.update({ embeds: [card], components: [] });
  return true;
}

export function suggestionsChannel() {
  return readConfig().suggestChannelId;
}
