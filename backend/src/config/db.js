import mongoose from 'mongoose';
import config from './env.js';
import logger from './logger.js';

let memoryServer = null;
let connectionPromise = null;
let dbStatus = {
  connected: false,
  mode: 'uninitialized',
  uriHost: null,
  lastError: null,
};

function sanitizeUriHost(uri = '') {
  try {
    const parsed = new URL(uri.replace(/^mongodb\+srv:/, 'https:').replace(/^mongodb:/, 'http:'));
    return parsed.hostname || 'mongodb';
  } catch {
    return 'mongodb';
  }
}

async function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    mongoose.set('strictQuery', true);

    const isAtlas = config.mongoUri.startsWith('mongodb+srv://');
    const maxAttempts = config.mongoMemoryFallback ? 1 : 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await mongoose.connect(config.mongoUri, {
          dbName: 'ai_website_detector',
          serverSelectionTimeoutMS: config.mongoMemoryFallback ? 2500 : 10000,
          connectTimeoutMS: 10000,
          socketTimeoutMS: 45000,
          maxPoolSize: config.isVercel ? 5 : 20,
          minPoolSize: config.isVercel ? 0 : 2,
          retryWrites: true,
          ...(isAtlas ? { tls: true } : {}),
        });
        const host = mongoose.connection.host || sanitizeUriHost(config.mongoUri);
        dbStatus = {
          connected: true,
          mode: isAtlas ? 'atlas' : 'local',
          uriHost: host,
          dbName: mongoose.connection.name || 'ai_website_detector',
          lastError: null,
        };
        logger.info({ mode: dbStatus.mode, host, dbName: dbStatus.dbName }, 'MongoDB connected successfully');
        return mongoose.connection;
      } catch (err) {
        dbStatus.lastError = err.message;
        logger.warn({ attempt, mode: isAtlas ? 'atlas' : 'local', error: err.message }, 'MongoDB connection attempt failed');
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1500 * attempt));
        }
      }
    }

    if (config.mongoMemoryFallback && !config.isProd) {
      logger.warn(
        'Local MongoDB daemon unreachable; starting development mongodb-memory-server instance (ephemeral data).'
      );
      const mmsMod = await import('mongodb-memory-server');
      const MongoMemoryServer = mmsMod.MongoMemoryServer || mmsMod.default?.MongoMemoryServer;
      memoryServer = await MongoMemoryServer.create({
        instance: { dbName: 'ai_website_detector' },
      });
      const memUri = memoryServer.getUri();
      await mongoose.connect(memUri);
      dbStatus = {
        connected: true,
        mode: 'memory-server-dev',
        uriHost: '127.0.0.1 (ephemeral dev mongod)',
        lastError: null,
      };
      logger.warn({ mode: dbStatus.mode }, 'Development MongoMemoryServer connected');
      return mongoose.connection;
    }

    throw new Error(`Unable to connect to MongoDB: ${dbStatus.lastError}`);
  })();

  try {
    return await connectionPromise;
  } catch (err) {
    connectionPromise = null;
    throw err;
  }
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  dbStatus.connected = false;
}

function getDatabaseStatus() {
  return {
    ...dbStatus,
    readyState: mongoose.connection.readyState,
  };
}

export {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
};