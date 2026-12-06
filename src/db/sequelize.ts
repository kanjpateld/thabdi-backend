import { Sequelize } from 'sequelize';
import pg from 'pg';
import { databaseUrl, isProd, isVercel } from '../config/env';

// Return DATE columns as plain 'YYYY-MM-DD' strings (no timezone shifting).
pg.types.setTypeParser(1082, (v: string) => v);

// Hosted Postgres (Neon, etc.) needs TLS. Sequelize ignores `sslmode` in the URL, so turn it on explicitly.
const needsSsl = /[?&]sslmode=(require|verify-ca|verify-full)/.test(databaseUrl);

export const sequelize = new Sequelize(databaseUrl, {
  dialect: 'postgres',
  // Pass the driver directly so serverless bundlers include it (Sequelize loads it dynamically otherwise).
  dialectModule: pg,
  dialectOptions: needsSsl ? { ssl: { require: true, rejectUnauthorized: true } } : {},
  logging: false,
  define: { underscored: true, timestamps: true },
  // Serverless: many short-lived instances, so keep each pool small (Neon's pooler does the rest).
  pool: { max: isVercel ? 3 : isProd ? 20 : 10, min: 0, idle: 10000, acquire: 30000 },
});
