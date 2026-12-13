import { MessageFlags, SlashCommandBuilder } from 'discord.js';

import { embed } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('userinfo')
  .setDescription('A member card: when they joined, their roles and how old their account is')
  .addUserOption((option) => option.setName('member').setDescription('who to look at (default: you)'));

export async function execute(interaction) {
  if (!interaction.guild) {
    await interaction.reply({ content: 'That only works inside a server.', flags: MessageFlags.Ephemeral });
    return;
  }

  const user = interaction.options.getUser('member') ?? interaction.user;
  await interaction.deferReply();

  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await interaction.editReply({ content: `${user.tag} is not in this server.` });
    return;
  }

  const roles =
    member.roles.cache
      .filter((role) => role.id !== interaction.guild.id)
      .sort((a, b) => b.position - a.position)
      .map((role) => `${role}`)
      .slice(0, 15)
      .join(' ') || 'none';

  const card = embed(member.user.tag).addFields(
    { name: 'Nickname', value: member.nickname ?? '—', inline: true },
    { name: 'Joined', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>`, inline: true },
    { name: 'Account made', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:D>`, inline: true },
    { name: 'Id', value: member.id, inline: true },
    { name: 'Bot', value: member.user.bot ? 'yes' : 'no', inline: true },
    { name: 'Top role', value: `${member.roles.highest}`, inline: true },
    { name: 'Roles', value: roles.slice(0, 1000), inline: false },
  );

  card.setThumbnail(member.displayAvatarURL({ size: 128 }));

  await interaction.editReply({ embeds: [card] });
}
