import { SlashCommandBuilder } from 'discord.js';

import { getProfile, links } from '../../websteal.js';
import { buttonRows, embed, linkButton } from '../ui.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const data = new SlashCommandBuilder()
  .setName('compare')
  .setDescription('Two websteal players side by side')
  .addStringOption((option) =>
    option.setName('player').setDescription('first websteal username').setRequired(true).setMaxLength(40),
  )
  .addStringOption((option) =>
    option.setName('other').setDescription('second websteal username').setRequired(true).setMaxLength(40),
  );

function row(profile) {
  const counts = profile.counts ?? {};
  const joined = profile.createdAt ? `<t:${Math.floor(profile.createdAt / 1000)}:D>` : 'an unknown day';
  return `**${profile.name}** (@${profile.handle}) — ${number(counts.worlds)} worlds · ${number(counts.followers)} followers · ${number(counts.friends)} friends · joined ${joined}`;
}

export async function execute(interaction) {
  const one = interaction.options.getString('player', true).trim().replace(/^@/, '');
  const two = interaction.options.getString('other', true).trim().replace(/^@/, '');
  await interaction.deferReply();

  const [first, second] = await Promise.all([getProfile(one), getProfile(two)]);
  const missing = [first ? null : one, second ? null : two].filter(Boolean);

  if (missing.length) {
    await interaction.editReply({
      content: `No websteal account called ${missing.map((handle) => `\`${handle}\``).join(' or ')} — that is the username, not the display name.`,
    });
    return;
  }

  await interaction.editReply({
    embeds: [embed(`${first.name} vs ${second.name}`, `${row(first)}\n\n${row(second)}`)],
    components: buttonRows([
      linkButton(`@${first.handle}`, links.profile(first.handle)),
      linkButton(`@${second.handle}`, links.profile(second.handle)),
    ]),
  });
}
