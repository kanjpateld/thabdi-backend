import type { MigrationFn } from 'umzug';
import type { QueryInterface } from 'sequelize';

/**
 * Admins log in with a username instead of an email.
 * Existing rows keep the part before "@" (admin@kathiyawadi.local -> admin); a clash gets "_<id>" appended.
 */
export const up: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  await qi.sequelize.query(`
    ALTER TABLE admins RENAME COLUMN email TO username;
    ALTER TABLE admins RENAME CONSTRAINT admins_email_key TO admins_username_key;
    UPDATE admins a SET username = LEFT(LOWER(SPLIT_PART(a.username, '@', 1)), 40) ||
      CASE WHEN (SELECT COUNT(*) FROM admins b
                 WHERE LOWER(SPLIT_PART(b.username, '@', 1)) = LOWER(SPLIT_PART(a.username, '@', 1))) > 1
           THEN '_' || a.id ELSE '' END;
    ALTER TABLE admins ALTER COLUMN username TYPE VARCHAR(50);
  `);
};

export const down: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  await qi.sequelize.query(`
    ALTER TABLE admins ALTER COLUMN username TYPE VARCHAR(150);
    UPDATE admins SET username = username || '@kathiyawadi.local';
    ALTER TABLE admins RENAME CONSTRAINT admins_username_key TO admins_email_key;
    ALTER TABLE admins RENAME COLUMN username TO email;
  `);
};
