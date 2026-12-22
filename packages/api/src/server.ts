import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { connect } from './db/client.js';

const config = loadConfig(process.env);
const { db, close } = connect(config.databaseUrl);
const app = await buildApp({ db, config });
app.addHook('onClose', close);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ host: config.host, port: config.port });
