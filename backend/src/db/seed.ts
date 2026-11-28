import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { hashAccessKey } from '../shared/utils/crypto.js';
import { getPool, closePool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedDir = path.resolve(__dirname, '../../../database/seed');

async function runSeed(): Promise<void> {
  const pool = getPool();
  const files = (await fs.readdir(seedDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = await fs.readFile(path.join(seedDir, file), 'utf8');
    await pool.query(sql);
    console.log(`Executed seed script: ${file}`);
  }

  if (env.BOOTSTRAP_ADMIN_KEY) {
    const existingAdmin = await pool.query<{ id: string }>(
      'SELECT id FROM admin_users WHERE username = $1',
      [env.BOOTSTRAP_ADMIN_USERNAME]
    );
    if (existingAdmin.rowCount === 0) {
      const hash = await hashAccessKey(env.BOOTSTRAP_ADMIN_KEY);
      await pool.query(
        `INSERT INTO admin_users (username, display_name, access_key_hash, role, is_active)
         VALUES ($1, $2, $3, 'SUPER_ADMIN', TRUE)`,
        [env.BOOTSTRAP_ADMIN_USERNAME, 'School Administrator', hash]
      );
      console.log(`Created bootstrap admin user: ${env.BOOTSTRAP_ADMIN_USERNAME}`);
    } else {
      console.log(`Bootstrap admin user "${env.BOOTSTRAP_ADMIN_USERNAME}" already exists.`);
    }
  } else {
    console.log('BOOTSTRAP_ADMIN_KEY not set; skipped bootstrap admin creation.');
  }
}

runSeed()
  .then(async () => {
    console.log('Database seeding completed.');
    await closePool();
  })
  .catch(async (err) => {
    console.error('Seeding failed:', err);
    await closePool();
    process.exit(1);
  });
