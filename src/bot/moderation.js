// The moderation panel: one message whose buttons warn, mute, kick and ban, and
// a form for the settings, so a moderator never needs the dashboard. Every
// punishment lands in the mod log with the member's websteal handle, and is
// offered to websteal itself when WEBSTEAL_MOD_URL is set.

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';

import { readConfig, writeConfig } from '../store.js';
import { settingsPersistence, pushSettings } from './settingsSync.js';
import { stamp } from './alerts.js';
import { clip, embed, linkButton, buttonRows } from './ui.js';
import { links } from '../websteal.js';

const colors = { warn: 0xe8b464, mute: 0xe8b464, kick: 0xe07070, ban: 0xe07070 };

const actions = {
  warn: {
    label: 'Warn',
    style: ButtonStyle.Secondary,
    title: 'Warn a member',
    permission: PermissionFlagsBits.ModerateMembers,
    done: 'warned',
  },
  mute: {
    label: 'Mute',
    style: ButtonStyle.Primary,
    title: 'Mute a member',
    permission: PermissionFlagsBits.ModerateMembers,
    done: 'muted',
  },
  kick: {
    label: 'Kick',
    style: ButtonStyle.Danger,
    title: 'Kick a member',
    permission: PermissionFlagsBits.KickMembers,
    done: 'kicked',
  },
  ban: {
    label: 'Ban',
    style: ButtonStyle.Danger,
    title: 'Ban a member',
    permission: PermissionFlagsBits.BanMembers,
    done: 'banned',
  },
};

// --- the panel ------------------------------------------------------------

function actionButton(action) {
  const chosen = actions[action];
  return new ButtonBuilder().setCustomId(`mod:${action}`).setLabel(chosen.label).setStyle(chosen.style);
}

export function panelMessage() {
  const card = embed(
    'Moderation',
    'Tap an action. You are asked for the member, the reason and their websteal handle, then it is carried out and written to the mod log.',
  ).addFields(
    { name: 'Warn', value: 'Notes it in the log and tells the member.', inline: true },
    { name: 'Mute', value: 'Times them out for the minutes you type.', inline: true },
    { name: 'Kick', value: 'Removes them from the server.', inline: true },
    { name: 'Ban', value: 'Bans them, optionally deleting their recent messages.', inline: true },
    { name: 'Settings', value: 'Turns message moderation on or off, sets blocked words and the log channel.', inline: false },
  );

  return {
    embeds: [card],
    components: [
      new ActionRowBuilder().addComponents(
        actionButton('warn'),
        actionButton('mute'),
        actionButton('kick'),
        actionButton('ban'),
        new ButtonBuilder().setCustomId('mod:settings').setLabel('Settings').setStyle(ButtonStyle.Secondary),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

// Posts the panel in the channel picked on the dashboard, or edits the one
// already there so a restart does not leave a second copy.
export async function ensureModPanel(client) {
  const config = readConfig();
  if (!config.modPanelChannelId || !client.isReady()) return false;

  const channel = await client.channels.fetch(config.modPanelChannelId).catch(() => null);
  if (!channel?.isTextBased()) return false;

  const existing = config.modPanelMessageId
    ? await channel.messages.fetch(config.modPanelMessageId).catch(() => null)
    : null;

  if (existing) {
    await existing.edit(panelMessage()).catch((err) => console.error(`Could not refresh the moderation panel: ${err.message}`));
    return true;
  }

  try {
    const sent = await channel.send(panelMessage());
    writeConfig({ modPanelMessageId: sent.id });
    return true;
  } catch (err) {
    console.error(`Could not post the moderation panel: ${err.message}`);
    return false;
  }
}

// --- the forms ------------------------------------------------------------

function row(input) {
  return new ActionRowBuilder().addComponents(input);
}

function short(id, label, value = '', required = true, max = 100) {
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setLabel(label.slice(0, 45))
    .setStyle(TextInputStyle.Short)
    .setRequired(required)
    .setMaxLength(max);
  if (value) input.setValue(value);
  return input;
}

function long(id, label, value = '', required = true) {
  return row(
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label.slice(0, 45))
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(required)
      .setMaxLength(1000)
      .setValue(value),
  );
}

function actionForm(action) {
  const chosen = actions[action];
  const form = new ModalBuilder().setCustomId(`mod:${action}`).setTitle(chosen.title);

  form.addComponents(row(short('user', 'Member: @mention or user id')));
  if (action === 'mute') form.addComponents(row(short('minutes', 'Minutes (1 to 10080)', '10')));
  if (action === 'ban') form.addComponents(row(short('days', 'Delete their messages, days 0 to 7', '0', false)));
  form.addComponents(row(short('handle', 'Their websteal handle (optional)', '', false)));
  form.addComponents(long('reason', 'Reason', '', true));
  return form;
}

function settingsForm() {
  const config = readConfig();
  const form = new ModalBuilder().setCustomId('mod:settings').setTitle('Moderation settings');

  form.addComponents(row(short('enabled', 'Delete links and words: yes or no', config.moderationEnabled ? 'yes' : 'no')));
  form.addComponents(row(short('links', 'Delete messages with links: yes or no', config.moderationBlockLinks ? 'yes' : 'no')));
  form.addComponents(long('words', 'Blocked words, comma separated', config.moderationBlockedWords ?? '', false));
  form.addComponents(row(short('log', 'Mod log channel id', config.modLogChannelId ?? '', false)));
  return form;
}

// --- carrying it out ------------------------------------------------------

export async function handleModeration(interaction) {
  if (!interaction.isButton() && !interaction.isModalSubmit()) return false;
  if (!String(interaction.customId).startsWith('mod:')) return false;

  const action = String(interaction.customId).slice(4);

  try {
    if (interaction.isButton()) await openForm(interaction, action);
    else await submitForm(interaction, action);
  } catch (err) {
    console.error(`Moderation ${action} failed:`, err);
    const notice = { content: `That did not work: ${err.message}`, flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(notice).catch(() => {});
    else await interaction.reply(notice).catch(() => {});
  }

  return true;
}

async function openForm(interaction, action) {
  if (action === 'settings') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({ content: 'Only someone who can manage the server can change these.', flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.showModal(settingsForm());
    return;
  }

  const chosen = actions[action];
  if (!chosen) return;

  if (!interaction.memberPermissions?.has(chosen.permission)) {
    await interaction.reply({ content: `You need the ${chosen.label.toLowerCase()} permission for that.`, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.showModal(actionForm(action));
}

function yes(value, fallback) {
  const answer = String(value ?? '').trim().toLowerCase();
  if (['yes', 'on', 'true', '1', 'y'].includes(answer)) return true;
  if (['no', 'off', 'false', '0', 'n'].includes(answer)) return false;
  return fallback;
}

async function submitForm(interaction, action) {
  if (action === 'settings') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const config = readConfig();
    const next = writeConfig({
      moderationEnabled: yes(interaction.fields.getTextInputValue('enabled'), config.moderationEnabled),
      moderationBlockLinks: yes(interaction.fields.getTextInputValue('links'), config.moderationBlockLinks),
      moderationBlockedWords: interaction.fields.getTextInputValue('words').slice(0, 1000),
      modLogChannelId: interaction.fields.getTextInputValue('log').trim().slice(0, 32) || config.modLogChannelId,
    });

    const kept = await pushSettings(interaction.client);

    await interaction.editReply({
      content: [
        `Moderation is **${next.moderationEnabled ? 'on' : 'off'}**; links are **${next.moderationBlockLinks ? 'removed' : 'left alone'}**.`,
        `Blocked words: ${next.moderationBlockedWords.trim() ? next.moderationBlockedWords.trim() : '_none_'}`,
        `Mod log channel: ${next.modLogChannelId ? `<#${next.modLogChannelId}>` : '_not set_'}`,
        settingsPersistence() === 'channel' ? '' : 'This host forgets settings on restart: set SETTINGS_CHANNEL_ID.',
      ].filter(Boolean).join('\n'),
    });
    return;
  }

  const chosen = actions[action];
  if (!chosen) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const guild = interaction.guild;
  const member = await findMember(guild, interaction.fields.getTextInputValue('user'));
  const reason = interaction.fields.getTextInputValue('reason').trim() || 'No reason given.';
  const handle = interaction.fields.getTextInputValue('handle').trim().replace(/^@/, '') || null;

  if (!member) {
    await interaction.editReply({ content: 'No member matches that. Give an @mention or their user id.' });
    return;
  }

  if (member.id === interaction.user.id || member.id === interaction.client.user.id) {
    await interaction.editReply({ content: 'That is you, or the bot. Pick someone else.' });
    return;
  }

  if (member.permissions.has(PermissionFlagsBits.Administrator)) {
    await interaction.editReply({ content: `${member.user.tag} is an administrator, so Discord will not let the bot touch them.` });
    return;
  }

  let detail = '';
  if (action === 'warn') {
    await member.send({ content: `You were warned in **${guild.name}**: ${reason}` }).catch(() => {});
  } else if (action === 'mute') {
    const minutes = Math.min(10_080, Math.max(1, Number(interaction.fields.getTextInputValue('minutes')) || 10));
    await member.timeout(minutes * 60_000, `${reason} (by ${interaction.user.tag})`);
    detail = `${minutes} minute(s)`;
    await member.send({ content: `You were muted in **${guild.name}** for ${minutes} minute(s): ${reason}` }).catch(() => {});
  } else if (action === 'kick') {
    await member.send({ content: `You were removed from **${guild.name}**: ${reason}` }).catch(() => {});
    await member.kick(`${reason} (by ${interaction.user.tag})`);
  } else if (action === 'ban') {
    const days = Math.min(7, Math.max(0, Number(interaction.fields.getTextInputValue('days')) || 0));
    await member.send({ content: `You were banned from **${guild.name}**: ${reason}` }).catch(() => {});
    await guild.members.ban(member.id, {
      deleteMessageSeconds: days * 86_400,
      reason: `${reason} (by ${interaction.user.tag})`,
    });
    detail = days ? `their messages from the last ${days} day(s) removed` : 'no messages removed';
  }

  const websteal = await applyWebsteal({ action, handle, reason, moderator: interaction.user.tag, guild: guild.name });

  await postModLog(interaction.client, {
    action,
    member,
    moderator: interaction.user,
    handle,
    reason,
    detail,
    websteal,
  });

  await interaction.editReply({
    content: [
      `**${member.user.tag}** was ${chosen.done}${detail ? ` — ${detail}` : ''}.`,
      handle ? `websteal handle: @${handle} — ${websteal.note}` : `No websteal handle given, so nothing went to websteal.`,
    ].join('\n'),
  });
}

async function findMember(guild, input) {
  const asked = String(input ?? '').trim();
  const id = asked.replace(/[<@!>]/g, '');
  if (/^\d{15,25}$/.test(id)) return guild.members.fetch(id).catch(() => null);

  const name = asked.replace(/^@/, '').toLowerCase();
  const known = guild.members.cache.find(
    (member) => member.user.tag.toLowerCase() === name || member.user.username.toLowerCase() === name,
  );
  if (known) return known;

  const found = await guild.members.search({ query: name, limit: 1 }).catch(() => null);
  return found?.first() ?? null;
}

// websteal itself has no public moderation API, so a punishment is offered to
// one when the host names it; otherwise the mod log is the record.
async function applyWebsteal({ action, handle, reason, moderator, guild }) {
  if (!handle) return { applied: false, note: 'no handle given.' };

  const url = process.env.WEBSTEAL_MOD_URL?.trim();
  const token = process.env.WEBSTEAL_MOD_TOKEN?.trim();
  if (!url || !token) {
    return { applied: false, note: 'websteal has no public moderation API, so it is recorded here only.' };
  }

  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/punishments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ handle, action, reason, moderator, server: guild, at: new Date().toISOString() }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return { applied: true, note: `sent to websteal for @${handle}.` };
  } catch (err) {
    return { applied: false, note: `websteal did not accept it (${err.message}).` };
  }
}

async function postModLog(client, { action, member, moderator, handle, reason, detail, websteal }) {
  const { modLogChannelId } = readConfig();
  if (!modLogChannelId) return;

  const channel = await client.channels.fetch(modLogChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  const card = embed(`${actions[action].label} · ${member.user.tag}`, null, {
    color: colors[action] ?? colors.warn,
    footer: 'websteal bot · moderation panel',
    fields: [
      { name: 'Member', value: `${member.user.tag} (${member.id})`, inline: true },
      { name: 'By', value: `${moderator.tag}`, inline: true },
      { name: 'When', value: stamp(), inline: true },
      { name: 'Reason', value: clip(reason, 1000), inline: false },
      {
        name: 'websteal',
        value: handle ? `@${handle} — ${websteal.note}` : 'No handle given, so nothing went to websteal.',
        inline: false,
      },
    ],
  });

  if (detail) card.addFields({ name: 'Detail', value: detail, inline: false });

  await channel
    .send({
      embeds: [card],
      components: handle ? buttonRows([linkButton(`@${handle} on websteal`, links.profile(handle))]) : [],
      allowedMentions: { parse: [] },
    })
    .catch((err) => console.error(`Could not post the mod log entry: ${err.message}`));
}
