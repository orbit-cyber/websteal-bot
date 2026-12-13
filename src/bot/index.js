import { ActivityType, Client, Collection, Events, GatewayIntentBits, MessageFlags } from 'discord.js';

import { readConfig } from '../store.js';
import { getTop, links, site } from '../websteal.js';
import { boardText, boards } from './boards.js';
import { commands } from './commands/index.js';
import { buttonRows, embed, linkButton } from './ui.js';

export function startBot() {
  const intents = [GatewayIntentBits.Guilds];
  // Only members who arrive need the privileged Server Members intent.
  if (process.env.MEMBERS_INTENT === 'true') intents.push(GatewayIntentBits.GuildMembers);

  const client = new Client({ intents });
  client.commands = new Collection(commands.map((command) => [command.data.name, command]));

  client.once(Events.ClientReady, (bot) => onReady(bot));
  client.on(Events.InteractionCreate, (interaction) => onInteraction(interaction));
  client.on(Events.GuildMemberAdd, (member) => onMemberJoin(member));
  client.on(Events.GuildCreate, (guild) => onGuildJoin(guild));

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
