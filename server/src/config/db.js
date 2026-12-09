import mongoose from 'mongoose';

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export function getDatabaseStatus() {
  return READY_STATES[mongoose.connection.readyState] ?? 'unknown';
}

export async function connectDatabase(mongoUri) {
  if (!mongoUri) {
    console.warn('[db] MONGODB_URI is not set; skipping MongoDB connection.');
    return false;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log('[db] Connected to MongoDB');
    return true;
  } catch (error) {
    console.warn(`[db] MongoDB connection unavailable: ${error.message}`);
    return false;
  }
}
