/**
 * Recreates the test database schema once per test run (uses TEST_DATABASE_URL).
 */
export default async function globalSetup() {
  process.env.NODE_ENV = 'test';
  const { resetDatabase, migrateUp } = await import('../db/migrate');
  const { sequelize } = await import('../db/sequelize');
  await resetDatabase();
  await migrateUp();
  await sequelize.close();
}
