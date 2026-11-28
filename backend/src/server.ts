import { createApp } from './app.js';
import { env } from './config/env.js';
import { closePool, getPool } from './db/pool.js';
import { createStorageProvider } from './shared/storage/storageProvider.js';

const db = getPool();
const storage = createStorageProvider();
const app = createApp({ db, storage });

const server = app.listen(env.PORT, () => {
  console.log(`Anshul - Drive App API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
