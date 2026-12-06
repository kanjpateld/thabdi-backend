import { SequelizeStorage, Umzug } from 'umzug';
import { sequelize } from './sequelize';
import * as m0001 from './migrations/0001-initial-schema';
import * as m0002 from './migrations/0002-admin-username';

/**
 * Migrations are registered explicitly (not globbed) so they work both under tsx
 * and inside the bundled production build.
 */
const migrations = [
  { name: '0001-initial-schema', ...m0001 },
  { name: '0002-admin-username', ...m0002 },
];

export const umzug = new Umzug({
  migrations: migrations.map((m) => ({
    name: m.name,
    // Each migration runs as one multi-statement query, which Postgres executes atomically.
    up: async () => m.up({ name: m.name, context: sequelize.getQueryInterface() }),
    down: async () => m.down({ name: m.name, context: sequelize.getQueryInterface() }),
  })),
  context: sequelize.getQueryInterface(),
  storage: new SequelizeStorage({ sequelize, tableName: 'schema_migrations' }),
  logger: process.env.NODE_ENV === 'test' ? undefined : console,
});

export async function migrateUp() {
  return umzug.up();
}

export async function resetDatabase() {
  await sequelize.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}

const isCli = process.argv[1] && /migrate\.(ts|js)$/.test(process.argv[1]);
if (isCli) {
  const cmd = process.argv[2] ?? 'up';
  (async () => {
    try {
      if (cmd === 'up') await umzug.up();
      else if (cmd === 'down') await umzug.down();
      else if (cmd === 'reset') {
        await resetDatabase();
        console.log('Database schema reset.');
      } else throw new Error(`Unknown command: ${cmd}`);
      await sequelize.close();
    } catch (err) {
      console.error(err);
      await sequelize.close();
      process.exit(1);
    }
  })();
}
