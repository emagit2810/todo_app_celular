import { neon } from '@neondatabase/serverless';

const connectionString = import.meta.env.VITE_DATABASE_URL?.trim();

export const isRemoteDatabaseConfigured =
  !!connectionString &&
  !connectionString.includes('USER:PASSWORD@HOST') &&
  !connectionString.includes('replace_with');

const createDisabledSql = () => {
  return (() => {
    throw new Error('Remote sync disabled: missing VITE_DATABASE_URL.');
  }) as ReturnType<typeof neon>;
};

const sql = isRemoteDatabaseConfigured ? neon(connectionString) : createDisabledSql();

export default sql;
