// The buttons, menus and forms the bot answers besides commands: the moderation
// panel, tickets, self-roles, suggestions, polls and giveaways.

import { handleGiveaway } from './commands/giveaway.js';
import { handlePoll } from './commands/poll.js';
import { handleRoles } from './roles.js';
import { handleSuggestions } from './suggestions.js';
import { handleTickets } from './tickets.js';

export async function handleComponent(interaction) {
  const handlers = [handlePoll, handleGiveaway, handleTickets, handleRoles, handleSuggestions];

  for (const handle of handlers) {
    try {
      if (await handle(interaction)) return true;
    } catch (err) {
      console.error(`A component failed: ${err.message}`);
      return true;
    }
  }

  return false;
}
