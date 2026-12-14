// Self-roles: one message with a menu, built from the roles picked on the
// dashboard. Members add or remove a role themselves.

import {
  ActionRowBuilder,
  MessageFlags,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';

import { readConfig, writeConfig } from '../store.js';
import { embed } from './ui.js';

function panelMessage(roles) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId('roles:pick')
    .setPlaceholder(roles.length ? 'Choose a role' : 'No roles yet')
    .setMinValues(0)
    .setMaxValues(1)
    .addOptions(
      roles.slice(0, 10).map((role) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(role.name.slice(0, 100))
          .setValue(role.id)
          .setDescription('Add or remove this role'.slice(0, 100)),
      ),
    );

  return {
    embeds: [
      embed(
        'Pick your roles',
        roles.length
          ? 'Choose a role from the menu and it is added to you; choose it again to take it off.'
          : 'No roles have been picked yet. A manager can add them on the dashboard.',
      ),
    ],
    components: roles.length ? [new ActionRowBuilder().addComponents(menu)] : [],
    allowedMentions: { parse: [] },
  };
}

export async function ensureRolePanel(client) {
  const config = readConfig();
  if (!config.rolesChannelId || !client.isReady()) return false;

  const channel = await client.channels.fetch(config.rolesChannelId).catch(() => null);
  if (!channel?.isTextBased() || !channel.guild) return false;

  const roles = (config.selfRoles ?? [])
    .map((id) => channel.guild.roles.cache.get(String(id).trim()))
    .filter(Boolean)
    .slice(0, 10);

  const body = panelMessage(roles);
  const existing = config.rolesPanelMessageId
    ? await channel.messages.fetch(config.rolesPanelMessageId).catch(() => null)
    : null;

  if (existing) {
    await existing.edit(body).catch((err) => console.error(`Could not refresh the role panel: ${err.message}`));
    return true;
  }

  try {
    const sent = await channel.send(body);
    writeConfig({ rolesPanelMessageId: sent.id });
    return true;
  } catch (err) {
    console.error(`Could not post the role panel: ${err.message}`);
    return false;
  }
}

export async function handleRoles(interaction) {
  if (!interaction.isStringSelectMenu() || interaction.customId !== 'roles:pick') return false;

  const roleId = interaction.values[0];
  const config = readConfig();

  if (!roleId || !(config.selfRoles ?? []).map(String).includes(roleId)) {
    await interaction.reply({ content: 'That role is not on the list any more.', flags: MessageFlags.Ephemeral });
    return true;
  }

  const me = interaction.guild?.members?.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    await interaction.reply({ content: 'I need the Manage Roles permission to do that.', flags: MessageFlags.Ephemeral });
    return true;
  }

  const member = interaction.member;
  const role = interaction.guild.roles.cache.get(roleId);
  if (!role) {
    await interaction.reply({ content: 'That role is gone.', flags: MessageFlags.Ephemeral });
    return true;
  }

  if (me.roles.highest.comparePositionTo(role) <= 0) {
    await interaction.reply({
      content: `My own role has to sit above **${role.name}** before I can hand it out.`,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const had = member.roles.cache.has(roleId);
  if (had) await member.roles.remove(roleId).catch(() => {});
  else await member.roles.add(roleId).catch(() => {});

  await interaction.reply({
    content: had ? `Took **${role.name}** off you.` : `Gave you **${role.name}**.`,
    flags: MessageFlags.Ephemeral,
  });

  return true;
}
