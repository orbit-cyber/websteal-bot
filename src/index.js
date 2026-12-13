import 'dotenv/config';

import { report } from './bot/alerts.js';
import { startBot } from './bot/index.js';
import { startWeb } from './web/server.js';

// One process: the Discord bot and the web dashboard share the same settings.
const client = startBot();
startWeb(client);

// A failure nobody caught is a maintenance matter: say so in the alerts channel.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
  report(client, 'error', 'Unhandled error', reason);
});
