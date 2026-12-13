// The buttons and forms the bot answers besides commands: the moderation panel
// and the poll and giveaway buttons.

import { handleGiveaway } from './commands/giveaway.js';
import { handlePoll } from './commands/poll.js';

export async function handleComponent(interaction) {
  try {
    if (await handlePoll(interaction)) return true;
    if (await handleGiveaway(interaction)) return true;
  } catch (err) {
    console.error(`A button failed: ${err.message}`);
  }
  return false;
}
