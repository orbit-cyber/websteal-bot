import 'dotenv/config';

import { startBot } from './bot/index.js';
import { startWeb } from './web/server.js';

// One process: the Discord bot and the web dashboard share the same settings.
const client = startBot();
startWeb(client);
