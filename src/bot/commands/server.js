import { MessageFlags, SlashCommandBuilder } from 'discord.js';

import { embed } from '../ui.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const data = new SlashCommandBuilder().setName('server').setDescription('Facts about this Discord server');

export async function execute(interaction) {
  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({ content: 'That only works inside a server.', flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply();

  const owner = await guild.fetchOwner().catch(() => null);
  const created = guild.createdTimestamp ? `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>` : '—';
  const boosts = guild.premiumSubscriptionCount ?? 0;

  const card = embed(guild.name, guild.description?.trim() || null).addFields(
    { name: 'Members', value: number(guild.memberCount), inline: true },
    { name: 'Channels', value: number(guild.channels.cache.size), inline: true },
    { name: 'Roles', value: number(guild.roles.cache.size), inline: true },
    { name: 'Boosts', value: `${number(boosts)} · level ${guild.premiumTier ?? 0}`, inline: true },
    { name: 'Made', value: created, inline: true },
    { name: 'Owner', value: owner ? `${owner.user.tag}` : 'unknown', inline: true },
  );

  if (guild.iconURL()) card.setThumbnail(guild.iconURL({ size: 128 }));

  await interaction.editReply({ embeds: [card] });
}
