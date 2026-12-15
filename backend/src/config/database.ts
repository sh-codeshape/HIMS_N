import { Pool } from 'pg';
import { config } from './index';
import { logger } from './logger';

const isLocalDb =
  config.databaseUrl.includes('localhost') ||
  config.databaseUrl.includes('127.0.0.1') ||
  config.databaseUrl.includes('sslmode=disable');

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err: Error) => {
  logger.error({ err }, 'Unexpected error on idle client');
});

// Try to parse the database URL to log where we are connecting (hiding the password)
try {
  const dbUrl = new URL(config.databaseUrl);
  logger.info(`Database connection configured for host: ${dbUrl.hostname}, database: ${dbUrl.pathname.replace('/', '')}`);
} catch (e) {
  logger.warn('Could not parse database URL for logging.');
}

export const query = async (text: string, params?: any[]) => {
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  logger.debug({ query: text, params, duration, rows: res.rowCount }, 'Executed query');
  return res;
};

// Use this for transactions
export const getClient = async () => {
  const client = await pool.connect();
  const query = client.query;
  const release = client.release;
  // @ts-ignore
  const timeout = setTimeout(() => {
    logger.error('A client has been checked out for more than 5 seconds!');
    logger.error(`The last executed query on this client was: ${(client as any).lastQuery}`);
  }, 5000);

  // @ts-ignore
  client.query = (...args: any) => {
    // @ts-ignore
    client.lastQuery = args;
    return query.apply(client, args);
  };
  
  client.release = () => {
    clearTimeout(timeout);
    // @ts-ignore
    client.query = query;
    // @ts-ignore
    client.release = release;
    return release.apply(client);
  };
  
  return client;
};

export const db = {
  query,
  getClient,
  connect: pool.connect.bind(pool),
};

export default db;
