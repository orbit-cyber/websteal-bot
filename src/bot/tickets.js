// Tickets: one button that opens a private thread between the member and the
// staff. Everything the ticket needs is in the thread itself, so a restart does
// not lose any of it.

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';

import { readConfig, writeConfig } from '../store.js';
import { field, stamp } from './alerts.js';
import { embed } from './ui.js';

export function ticketPanel() {
  return {
    embeds: [
      embed(
        'Need a hand?',
        'Press the button and a private thread opens here — only you and the staff can see it. Say what you need and somebody will pick it up.',
      ),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket:open').setLabel('Open a ticket').setStyle(ButtonStyle.Primary),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

function controls() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket:claim').setLabel('Claim').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ticket:close').setLabel('Close').setStyle(ButtonStyle.Danger),
    ),
  ];
}

// Posts the panel where the dashboard says, or refreshes the one already there.
export async function ensureTicketPanel(client) {
  const config = readConfig();
  if (!config.ticketChannelId || !client.isReady()) return false;

  const channel = await client.channels.fetch(config.ticketChannelId).catch(() => null);
  if (!channel?.isTextBased()) return false;

  const existing = config.ticketPanelMessageId
    ? await channel.messages.fetch(config.ticketPanelMessageId).catch(() => null)
    : null;

  if (existing) {
    await existing.edit(ticketPanel()).catch((err) => console.error(`Could not refresh the ticket panel: ${err.message}`));
    return true;
  }

  try {
    const sent = await channel.send(ticketPanel());
    writeConfig({ ticketPanelMessageId: sent.id });
    return true;
  } catch (err) {
    console.error(`Could not post the ticket panel: ${err.message}`);
    return false;
  }
}

export async function handleTickets(interaction) {
  if (!interaction.isButton() || !String(interaction.customId).startsWith('ticket:')) return false;

  const action = String(interaction.customId).slice('ticket:'.length);

  try {
    if (action === 'open') await openTicket(interaction);
    else if (action === 'claim') await claimTicket(interaction);
    else if (action === 'close') await closeTicket(interaction);
  } catch (err) {
    console.error(`Ticket ${action} failed: ${err.message}`);
    const notice = { content: `That did not work: ${err.message}`, flags: MessageFlags.Ephemeral };
    if (interaction.replied || interaction.deferred) await interaction.followUp(notice).catch(() => {});
    else await interaction.reply(notice).catch(() => {});
  }

  return true;
}

async function openTicket(interaction) {
  const channel = interaction.channel;
  const me = interaction.guild?.members?.me;

  if (!channel?.threads || !me) {
    await interaction.reply({ content: 'Tickets only work inside a server.', flags: MessageFlags.Ephemeral });
    return;
  }

  const allowed =
    channel.permissionsFor(me)?.has(PermissionFlagsBits.CreatePrivateThreads) &&
    channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageThreads);

  if (!allowed) {
    await interaction.reply({
      content: 'I need Create Private Threads and Manage Threads to open a ticket here. Ask an admin to allow them.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const name = `ticket-${interaction.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90) || 'ticket';

  const thread = await channel.threads.create({
    name,
    type: ChannelType.PrivateThread,
    invitable: false,
    reason: `Ticket opened by ${interaction.user.tag}`,
  });

  await thread.members.add(interaction.user.id).catch(() => {});
  await thread
    .send({
      content: `<@${interaction.user.id}> — this is your ticket. Tell us what you need and someone will pick it up.`,
      components: controls(),
      allowedMentions: { users: [interaction.user.id] },
    })
    .catch(() => {});

  await interaction.reply({ content: `Your ticket is open: <#${thread.id}>`, flags: MessageFlags.Ephemeral });
}

async function claimTicket(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageThreads)) {
    await interaction.reply({ content: 'Only staff can claim a ticket.', flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.channel?.members?.add(interaction.user.id).catch(() => {});
  await interaction.reply({
    content: `Claimed by <@${interaction.user.id}>.`,
    allowedMentions: { users: [interaction.user.id] },
  });
}

async function closeTicket(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageThreads)) {
    await interaction.reply({ content: 'Only staff can close a ticket.', flags: MessageFlags.Ephemeral });
    return;
  }

  const thread = interaction.channel;
  const opener = thread?.members?.cache.find((member) => !member.user.bot)?.user ?? null;

  await interaction.reply({ content: 'Closing this ticket. It stays readable in the archive.' });

  await postLog(interaction.client, {
    thread,
    by: interaction.user,
    opener,
  });

  await thread?.setArchived(true).catch((err) => console.error(`Could not archive the ticket: ${err.message}`));
}

async function postLog(client, { thread, by, opener }) {
  const { modLogChannelId } = readConfig();
  if (!modLogChannelId) return;

  const channel = await client.channels.fetch(modLogChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  await channel
    .send({
      embeds: [
        embed('Ticket closed', `${thread?.name ? `\`${thread.name}\`` : 'A ticket'} was closed.`).addFields(
          field('Closed by', `${by.tag}`),
          field('Opened by', opener ? opener.tag : 'unknown'),
          field('When', stamp()),
        ),
      ],
      allowedMentions: { parse: [] },
    })
    .catch(() => {});
}
