"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = exports.getClient = exports.query = exports.pool = void 0;
const pg_1 = require("pg");
const index_1 = require("./index");
const logger_1 = require("./logger");
const isLocalDb = index_1.config.databaseUrl.includes('localhost') ||
    index_1.config.databaseUrl.includes('127.0.0.1') ||
    index_1.config.databaseUrl.includes('sslmode=disable');
exports.pool = new pg_1.Pool({
    connectionString: index_1.config.databaseUrl,
    ssl: isLocalDb ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
});
exports.pool.on('error', (err) => {
    logger_1.logger.error({ err }, 'Unexpected error on idle client');
});
// Try to parse the database URL to log where we are connecting (hiding the password)
try {
    const dbUrl = new URL(index_1.config.databaseUrl);
    logger_1.logger.info(`Database connection configured for host: ${dbUrl.hostname}, database: ${dbUrl.pathname.replace('/', '')}`);
}
catch (e) {
    logger_1.logger.warn('Could not parse database URL for logging.');
}
const summarizeSql = (text) => {
    const singleLine = String(text || '').replace(/\s+/g, ' ').trim();
    return singleLine.length > 200 ? `${singleLine.slice(0, 200)}...[truncated]` : singleLine;
};
const query = async (text, params) => {
    const start = Date.now();
    const paramCount = Array.isArray(params) ? params.length : 0;
    try {
        const res = await exports.pool.query(text, params);
        const duration = Date.now() - start;
        console.log(`[${new Date().toISOString()}] [DB ] ${summarizeSql(text)} (${duration}ms) | rows=${res.rowCount ?? 0} | params=${paramCount}`);
        return res;
    }
    catch (err) {
        const duration = Date.now() - start;
        console.error(`[${new Date().toISOString()}] [DB ERR] ${summarizeSql(text)} (${duration}ms) | params=${paramCount} | code=${err?.code || 'UNKNOWN'} | message=${err?.message || 'Query failed'}`);
        throw err;
    }
};
exports.query = query;
// Use this for transactions
const getClient = async () => {
    const client = await exports.pool.connect();
    const query = client.query;
    const release = client.release;
    // @ts-ignore
    const timeout = setTimeout(() => {
        logger_1.logger.error('A client has been checked out for more than 5 seconds!');
        logger_1.logger.error(`The last executed query on this client was: ${client.lastQuery}`);
    }, 5000);
    // @ts-ignore
    client.query = (...args) => {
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
exports.getClient = getClient;
exports.db = {
    query: exports.query,
    getClient: exports.getClient,
    connect: exports.pool.connect.bind(exports.pool),
};
exports.default = exports.db;
