import { SlashCommandBuilder } from 'discord.js';

import { arcadeGames, links } from '../../websteal.js';
import { buttonRows, embed, linkButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('arcade')
  .setDescription('The free arcade cabinets on websteal')
  .addStringOption((option) =>
    option
      .setName('game')
      .setDescription('Open one game instead of listing them all')
      .setRequired(false)
      .addChoices(...arcadeGames.map((game) => ({ name: game.name, value: game.key }))),
  );

export async function execute(interaction) {
  const key = interaction.options.getString('game');
  const games = key ? arcadeGames.filter((game) => game.key === key) : arcadeGames;
  const lines = games.map((game) => `**${game.name}** — ${game.blurb}`);

  await interaction.reply({
    embeds: [
      embed(
        games.length === 1 ? games[0].name : 'websteal arcade',
        `${lines.join('\n')}\n\nSeven cabinets, free to play, no account needed.`,
      ),
    ],
    components: buttonRows(
      games.map((game) => linkButton(key ? `Play ${game.name}` : game.name, links.game(game.key))),
    ),
  });
}
