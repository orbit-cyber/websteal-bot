import { MessageFlags, SlashCommandBuilder } from 'discord.js';

import { buttonRows, embed, linkButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('invite')
  .setDescription('Add this bot to a server, and open its dashboard');

export async function execute(interaction) {
  const clientId = interaction.client.application?.id ?? interaction.client.user?.id;
  if (!clientId) {
    await interaction.reply({
      content: 'The bot does not know its own id yet — try that again in a moment.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // The same permissions the README asks for: view channels, send messages,
  // embed links, read history, manage messages, time out, kick and ban, threads,
  // roles and reactions.
  const invite = `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=1494917147718&scope=bot%20applications.commands`;
  const dashboard = process.env.RENDER_EXTERNAL_URL?.replace(/\/+$/, '') ?? null;

  const buttons = [linkButton('Add it to a server', invite)];
  if (dashboard) buttons.push(linkButton('Open the dashboard', dashboard));

  await interaction.reply({
    embeds: [
      embed(
        'Add the websteal bot',
        dashboard
          ? `The dashboard lives at ${dashboard} and asks for its password every time it loads.`
          : 'The invite carries the bot and commands scopes plus the permissions the bot needs.',
      ),
    ],
    components: buttonRows(buttons),
    flags: MessageFlags.Ephemeral,
  });
}
