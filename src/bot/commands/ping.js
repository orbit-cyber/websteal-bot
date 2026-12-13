import { SlashCommandBuilder } from 'discord.js';

import { getTop } from '../../websteal.js';
import { embed } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('ping')
  .setDescription('Is the bot awake, and is websteal reachable?');

export async function execute(interaction) {
  await interaction.deferReply();

  const roundTrip = Date.now() - interaction.createdTimestamp;

  let worlds = 'unreachable';
  try {
    worlds = String((await getTop()).worlds.length);
  } catch {
    worlds = 'unreachable';
  }

  const card = embed('websteal bot').addFields(
    { name: 'Round trip', value: `${roundTrip} ms`, inline: true },
    { name: 'Uptime', value: uptime(process.uptime()), inline: true },
    { name: 'Servers', value: String(interaction.client.guilds.cache.size), inline: true },
    { name: 'Worlds listed', value: worlds, inline: true },
    { name: 'Gateway', value: `${Math.round(interaction.client.ws.ping)} ms`, inline: true },
  );

  await interaction.editReply({ embeds: [card] });
}

function uptime(seconds) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m ${total % 60}s`;
}
