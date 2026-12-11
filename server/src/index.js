import http from 'node:http';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { parseAllowedOrigins } from './config/env.js';
import { createSocketServer } from './socket/index.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN = parseAllowedOrigins(process.env.CLIENT_ORIGIN);
const MONGODB_URI = process.env.MONGODB_URI || '';

if (!process.env.JWT_SECRET?.trim()) {
  console.warn(
    '[auth] JWT_SECRET is not set; authentication endpoints require JWT_SECRET.'
  );
}

const app = createApp({ clientOrigin: CLIENT_ORIGIN });
const httpServer = http.createServer(app);
createSocketServer(httpServer, { clientOrigin: CLIENT_ORIGIN });

async function start() {
  await connectDatabase(MONGODB_URI);

  httpServer.listen(PORT, () => {
    console.log(`[server] FlowGuard API listening on http://localhost:${PORT}`);
  });
}

start();
