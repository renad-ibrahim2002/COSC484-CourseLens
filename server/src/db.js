const mongoose = require('mongoose');
const env = require('./config/env');

mongoose.set('strictQuery', true);

async function connect(uri = env.mongoUri) {
  await mongoose.connect(uri, { autoIndex: true, serverSelectionTimeoutMS: 10000 });
  return mongoose.connection;
}

/** True when the server supports multi-document transactions (replica sets such as Atlas, or sharded clusters). */
function supportsTransactions() {
  const type = mongoose.connection.getClient?.()?.topology?.description?.type;
  return !!type && type !== 'Single' && type !== 'Unknown';
}

/**
 * Runs fn(session) in a transaction so every write in it commits or none do. A standalone
 * MongoDB (a plain local install, or the in-memory test server) has no transactions, so there
 * fn runs with session = null.
 */
async function withTransaction(fn) {
  if (!supportsTransactions()) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { connect, mongoose, withTransaction, supportsTransactions };
