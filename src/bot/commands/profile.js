import { SlashCommandBuilder } from 'discord.js';

import { getProfile, links } from '../../websteal.js';
import { buttonRows, embed, linkButton } from '../ui.js';

export const data = new SlashCommandBuilder()
  .setName('profile')
  .setDescription('A websteal profile card')
  .addStringOption((option) =>
    option
      .setName('handle')
      .setDescription('websteal username, e.g. marc')
      .setRequired(true)
      .setMaxLength(40),
  );

export async function execute(interaction) {
  const handle = interaction.options.getString('handle', true);
  await interaction.deferReply();

  const profile = await getProfile(handle);
  if (!profile) {
    await interaction.editReply({
      content: `No websteal account called \`${handle}\` — that is the username, not the display name.`,
    });
    return;
  }

  const counts = profile.counts ?? {};
  const badges = (profile.badges ?? []).map((badge) => badge.label).join(' · ') || '—';
  const joined = profile.createdAt ? `<t:${Math.floor(profile.createdAt / 1000)}:D>` : '—';

  const card = embed(profile.name, profile.about?.trim() || null).addFields(
    { name: 'Handle', value: `@${profile.handle}`, inline: true },
    { name: 'Badges', value: badges, inline: true },
    { name: 'Joined', value: joined, inline: true },
    { name: 'Worlds', value: String(counts.worlds ?? 0), inline: true },
    { name: 'Followers', value: String(counts.followers ?? 0), inline: true },
    { name: 'Friends', value: String(counts.friends ?? 0), inline: true },
  );

  await interaction.editReply({
    embeds: [card],
    components: buttonRows([linkButton(`@${profile.handle} on websteal`, links.profile(profile.handle))]),
  });
}
