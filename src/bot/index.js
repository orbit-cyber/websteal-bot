import { ActivityType, Client, Collection, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits } from 'discord.js';

import { readConfig, writeConfig } from '../store.js';
import { getTop, links, site } from '../websteal.js';
import { boardText, boards } from './boards.js';
import { commands } from './commands/index.js';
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

  try {
    await registerCommands(bot);
  } catch (err) {
    console.error(`Could not register the slash commands: ${err.message}`);
  }

  startLeaderboardLoop(bot);
  startAutomationLoop(bot);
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
  } catch (err) {
    console.error(`Could not register commands in ${guild.name}: ${err.message}`);
  }
}

async function onInteraction(interaction) {
  if (!interaction.isChatInputCommand()) return;

  const command = interaction.client.commands.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`/${interaction.commandName} failed:`, err);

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
  const hasLink = config.moderationBlockLinks && /(?:https?:\/\/|www\.)\S+/i.test(content);
  if (!hasLink && !words.some((word) => content.includes(word))) return;
  await message.delete().catch((err) => console.error(`Could not moderate a message: ${err.message}`));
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
              embeds: [embed('websteal · Top game this month', `Currently #1 on the all-time leaderboard: **${String(world.title).slice(0, 200)}** · ${Number(world.plays || 0).toLocaleString()} total plays`) ],
              components: buttonRows([linkButton('Play this world', links.world(world.id))]),
              allowedMentions: { parse: [] },
            });
            writeConfig({ lastMonthlyPost: month });
          }
        } catch (err) { console.error(`Could not post the monthly game: ${err.message}`); }
      }
      if (config.automationChannelId && config.automationMessage && Date.now() - (Number(config.lastAutomationPost) || 0) >= (Number(config.automationIntervalHours) || 24) * 3_600_000) {
        try {
          const channel = await client.channels.fetch(config.automationChannelId);
          if (channel?.isTextBased()) {
            await channel.send({ content: config.automationMessage, allowedMentions: { parse: [] } });
            writeConfig({ lastAutomationPost: Date.now() });
          }
        } catch (err) { console.error(`Could not post the automatic message: ${err.message}`); }
      }
    } finally { running = false; }
  }
  tick().catch((err) => console.error(`Automation failed: ${err.message}`));
  setInterval(() => tick().catch((err) => console.error(`Automation failed: ${err.message}`)), 60_000);
}
