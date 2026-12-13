import { ActivityType, Client, Collection, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits } from 'discord.js';

import { readConfig, writeConfig } from '../store.js';
import { getTop, links, site } from '../websteal.js';
import { alert, field, modLog, report } from './alerts.js';
import { boardText, boards } from './boards.js';
import { commands } from './commands/index.js';
import { handleComponent } from './components.js';
import { ensureModPanel, handleModeration } from './moderation.js';
import { pushSettings, restoreSettings, settingsNote } from './settingsSync.js';
import { announceUpdate } from './updates.js';
import { buttonRows, embed, linkButton } from './ui.js';

export function startBot() {
  const intents = [GatewayIntentBits.Guilds];
  // Only members who arrive need the privileged Server Members intent.
  if (process.env.MEMBERS_INTENT === 'true') intents.push(GatewayIntentBits.GuildMembers);
  if (process.env.MESSAGE_CONTENT_INTENT === 'true') intents.push(GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent);

  const client = new Client({ intents });
  client.commands = new Collection(commands.map((command) => [command.data.name, command]));

  client.once(Events.ClientReady, (bot) => onReady(bot));
  client.on(Events.InteractionCreate, (interaction) => onInteraction(interaction));
  client.on(Events.GuildMemberAdd, (member) => onMemberJoin(member));
  client.on(Events.GuildCreate, (guild) => onGuildJoin(guild));
  client.on(Events.MessageCreate, (message) => moderateMessage(message));
  client.on(Events.GuildMemberRemove, (member) => onMemberLeave(member));

  // Maintenance: anything that takes the bot off Discord, or breaks a call, is
  // reported to the alerts channel when one is picked on the dashboard.
  client.on(Events.ShardDisconnect, (event, shardId) =>
    alert(
      client,
      'warning',
      'Disconnected from Discord',
      `Close code ${event.code}${event.reason ? ` — ${event.reason}` : ''}. It reconnects on its own.`,
      [field('Shard', shardId)],
    ).catch(() => {}),
  );
  client.on(Events.ShardReconnect, (shardId) =>
    alert(client, 'info', 'Back on Discord', 'The gateway reconnected.', [field('Shard', shardId)]).catch(() => {}),
  );
  client.on(Events.ShardError, (err, shardId) => report(client, 'error', 'Gateway error', err, [field('Shard', shardId)]));
  client.on(Events.Error, (err) => report(client, 'error', 'Bot error', err));

  const token = process.env.DISCORD_TOKEN?.trim();
  if (!token) {
    console.warn('No DISCORD_TOKEN set — the dashboard runs, the bot stays offline.');
    return client;
  }

  client.login(token).catch((err) => console.error(`Discord refused the login: ${err.message}`));
  return client;
}

async function onReady(bot) {
  console.log(`Signed in as ${bot.user.tag} — ${bot.guilds.cache.size} server(s)`);
  bot.user.setPresence({
    status: 'online',
    activities: [{ name: 'websteal.top', type: ActivityType.Watching }],
  });

  // The disk this container runs on may be thrown away by the next deploy, so
  // the settings the dashboard saved last time are taken back from Discord.
  await restoreSettings(bot).catch((err) => console.error(`Could not restore the settings: ${err.message}`));
  await ensureModPanel(bot).catch((err) => console.error(`Could not post the moderation panel: ${err.message}`));

  // Once per version: what this update brought, in the channel that was picked.
  await announceUpdate(bot).catch((err) => console.error(`Could not announce the update: ${err.message}`));

  try {
    await registerCommands(bot);
  } catch (err) {
    console.error(`Could not register the slash commands: ${err.message}`);
    await alert(bot, 'error', 'Commands not registered', err.message, [field('Details', String(err.stack ?? ''), false)]);
  }

  await alert(bot, 'info', 'Bot online', `Signed in as **${bot.user.tag}**.`, [
    field('Commands', bot.commands.size),
    field('Guilds', [...bot.guilds.cache.values()].map((guild) => guild.name).join(', ').slice(0, 1000) || 'none yet'),
    field('Settings', settingsNote(), false),
  ]);

  startLeaderboardLoop(bot);
  startAutomationLoop(bot);
  startWorldWatch(bot);
}

// A server's own commands show at once, where global ones can take an hour, so
// the bot registers in the servers it is in. GUILD_ID is only a fallback for a
// server whose commands should exist before the bot is invited there.
async function registerCommands(bot) {
  const body = commands.map((command) => command.data.toJSON());
  const guildIds = [...new Set([process.env.GUILD_ID?.trim(), ...bot.guilds.cache.keys()].filter(Boolean))];

  if (!guildIds.length) {
    await bot.application.commands.set(body);
    console.log(`Registered ${body.length} commands globally — they can take an hour to appear`);
    return;
  }

  for (const guildId of guildIds) {
    await bot.application.commands.set(body, guildId);
    console.log(`Registered ${body.length} commands in ${guildId}`);
  }
}

async function onGuildJoin(guild) {
  const client = guild.client;
  if (!client.isReady()) return;

  try {
    await client.application.commands.set(commands.map((command) => command.data.toJSON()), guild.id);
    console.log(`Invited to ${guild.name} — registered ${commands.length} commands there`);
    await alert(client, 'info', 'Joined a server', `Now in **${guild.name}** with ${guild.memberCount} member(s).`, [
      field('Server', `${guild.name} (${guild.id})`),
    ]);
  } catch (err) {
    console.error(`Could not register commands in ${guild.name}: ${err.message}`);
    report(client, 'error', `Could not register commands in ${guild.name}`, err);
  }
}

async function onInteraction(interaction) {
  // The moderation panel's buttons and its forms arrive here too, then the
  // poll and giveaway buttons.
  if (await handleModeration(interaction)) return;
  if (await handleComponent(interaction)) return;

  if (!interaction.isChatInputCommand()) return;

  const command = interaction.client.commands.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`/${interaction.commandName} failed:`, err);
    report(interaction.client, 'error', `/${interaction.commandName} failed`, err, [
      field('Command', `/${interaction.commandName}`),
      field('User', `${interaction.user.tag} (${interaction.user.id})`),
      field('Server', interaction.guild ? `${interaction.guild.name} (${interaction.guild.id})` : 'a direct message', false),
    ]);

    const notice = {
      content: 'websteal did not answer — try that again in a moment.',
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.deferred || interaction.replied) await interaction.followUp(notice).catch(() => {});
    else await interaction.reply(notice).catch(() => {});
  }
}

async function onMemberJoin(member) {
  const config = readConfig();
  if (!config.welcomeChannelId) return;

  const channel = await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  const text = String(config.welcomeMessage)
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{name}', member.displayName ?? member.user.username)
    .replaceAll('{count}', String(member.guild.memberCount))
    .replaceAll('{site}', `${site}/`);

  await channel.send({ embeds: [embed(`Welcome to ${member.guild.name}`, text)] }).catch(() => {});
}

function startWorldWatch(client) {
  async function tick() {
    const config = readConfig();
    if (!config.worldWatchChannelId) return;

    try {
      const world = (await getTop()).worlds[0];
      if (!world || world.id === config.lastTopWorldId) return;

      const first = !config.lastTopWorldId;
      writeConfig({ lastTopWorldId: world.id });
      if (first) return;

      const channel = await client.channels.fetch(config.worldWatchChannelId).catch(() => null);
      if (!channel?.isTextBased()) return;

      await channel.send({
        embeds: [
          embed(
            'New most played world',
            `**${String(world.title).slice(0, 200)}** by ${world.author} is now #1 with ${Number(world.plays || 0).toLocaleString()} plays.`,
          ),
        ],
        components: buttonRows([linkButton('Play this world', links.world(world.id))]),
        allowedMentions: { parse: [] },
      });
    } catch (err) {
      report(client, 'warning', 'The world watcher could not read websteal', err);
    }
  }

  tick().catch(() => {});
  setInterval(() => tick().catch(() => {}), 10 * 60_000);
}

async function onMemberLeave(member) {
  const config = readConfig();
  if (!config.goodbyeChannelId) return;

  const channel = await member.guild.channels.fetch(config.goodbyeChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  const text = String(config.goodbyeMessage)
    .replaceAll('{name}', member.displayName ?? member.user.username)
    .replaceAll('{user}', member.user.username)
    .replaceAll('{count}', String(member.guild.memberCount))
    .replaceAll('{site}', `${site}/`);

  await channel.send({ embeds: [embed('Someone left', text)] }).catch(() => {});
}

let lastPostAt = 0;

function startLeaderboardLoop(client) {
  setInterval(async () => {
    const config = readConfig();
    if (!config.leaderboardChannelId) return;

    const everyMs = Math.max(1, Number(config.leaderboardIntervalHours) || 24) * 3_600_000;
    if (Date.now() - lastPostAt < everyMs) return;
    lastPostAt = Date.now();

    try {
      await postLeaderboard(client, config);
    } catch (err) {
      console.error(`Could not post the leaderboard: ${err.message}`);
      report(client, 'warning', 'Leaderboard post failed', err, [field('Channel', config.leaderboardChannelId)]);
    }
  }, 60_000);
}

async function postLeaderboard(client, config) {
  const channel = await client.channels.fetch(config.leaderboardChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  const key = boards[config.leaderboardBoard] ? config.leaderboardBoard : 'richest';
  const top = await getTop();

  await channel.send({
    embeds: [embed(`websteal · ${boards[key].name}`, boardText(top, key, 10))],
    components: buttonRows([linkButton('Leaderboards on websteal', links.leaderboards)]),
  });
}

async function moderateMessage(message) {
  if (!message.guild || message.author.bot || message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;
  const configuredGuild = message.client.guilds.cache.get(process.env.GUILD_ID?.trim() ?? '') ?? message.client.guilds.cache.first();
  if (message.guild.id !== configuredGuild?.id) return;
  const config = readConfig();
  if (!config.moderationEnabled || process.env.MESSAGE_CONTENT_INTENT !== 'true') return;

  const content = message.content.toLowerCase();
  const words = String(config.moderationBlockedWords || '').split(',').map((word) => word.trim().toLowerCase()).filter(Boolean);
  const link = content.match(/(?:https?:\/\/|www\.)\S+/i)?.[0];
  const word = words.find((entry) => content.includes(entry));
  const hasLink = config.moderationBlockLinks && !!link;
  if (!hasLink && !word) return;

  try {
    await message.delete();
  } catch (err) {
    console.error(`Could not moderate a message: ${err.message}`);
    report(message.client, 'warning', 'Moderation could not remove a message', err, [
      field('Author', `${message.author.tag} (${message.author.id})`),
      field('Channel', message.channel?.name ? `#${message.channel.name}` : 'unknown', false),
    ]);
    return;
  }

  await modLog(message.client, {
    message,
    reason: hasLink && word ? 'A link and a blocked phrase' : hasLink ? 'A link' : 'A blocked phrase',
    matched: word ? `“${word}”` : link,
  });
}

function startAutomationLoop(client) {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const config = readConfig();
      const month = new Date().toISOString().slice(0, 7);
      if (config.monthlyChannelId && config.lastMonthlyPost !== month) {
        try {
          const channel = await client.channels.fetch(config.monthlyChannelId);
          const world = (await getTop()).worlds[0];
          if (channel?.isTextBased() && world) {
            await channel.send({
              embeds: [embed('websteal · Top game this month', `Currently #1 on the all-time leaderboard: **${String(world.title).slice(0, 200)}** · ${Number(world.plays || 0).toLocaleString()} total plays`)],
              components: buttonRows([linkButton('Play this world', links.world(world.id))]),
              allowedMentions: { parse: [] },
            });
            writeConfig({ lastMonthlyPost: month });
            pushSettings(client).catch(() => {});
          }
        } catch (err) {
          console.error(`Could not post the monthly game: ${err.message}`);
          report(client, 'warning', 'Monthly game post failed', err, [field('Channel', config.monthlyChannelId)]);
        }
      }
      if (config.automationChannelId && config.automationMessage && Date.now() - (Number(config.lastAutomationPost) || 0) >= (Number(config.automationIntervalHours) || 24) * 3_600_000) {
        try {
          const channel = await client.channels.fetch(config.automationChannelId);
          if (channel?.isTextBased()) {
            await channel.send({ content: config.automationMessage, allowedMentions: { parse: [] } });
            writeConfig({ lastAutomationPost: Date.now() });
            pushSettings(client).catch(() => {});
          }
        } catch (err) {
          console.error(`Could not post the automatic message: ${err.message}`);
          report(client, 'warning', 'Automatic message failed', err, [field('Channel', config.automationChannelId)]);
        }
      }
    } finally {
      running = false;
    }
  }
  tick().catch((err) => console.error(`Automation failed: ${err.message}`));
  setInterval(() => tick().catch((err) => console.error(`Automation failed: ${err.message}`)), 60_000);
}
