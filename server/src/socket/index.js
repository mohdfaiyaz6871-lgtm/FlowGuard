import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { getJwtConfig, parseAllowedOrigins } from '../config/env.js';
import { Location, User } from '../models/index.js';
import { resolveLocation } from '../utils/location.js';

let ioInstance = null;

export function staffLocationRoom(locationId) {
  return `location:${String(locationId)}`;
}

export function boardLocationRoom(locationCode) {
  return `board:${String(locationCode).toUpperCase()}`;
}

function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.trim();
  }

  const header = socket.handshake.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }

  return null;
}

export async function authenticateStaffHandshake(socket) {
  const token = extractSocketToken(socket);
  if (!token) {
    throw new Error('UNAUTHORIZED');
  }

  const { secret } = getJwtConfig();
  let payload;
  try {
    payload = jwt.verify(token, secret);
  } catch {
    throw new Error('UNAUTHORIZED');
  }

  if (!payload?.sub) {
    throw new Error('UNAUTHORIZED');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    throw new Error('UNAUTHORIZED');
  }

  const location = await resolveLocation(user);
  return {
    user,
    location,
  };
}

export function isAuthorizedForLocationRoom(user, resolvedLocationId, requestedLocationId) {
  if (!requestedLocationId) return false;
  const target = String(requestedLocationId);
  if (user?.locationId) {
    return String(user.locationId) === target;
  }
  return String(resolvedLocationId) === target;
}

export function createSocketServer(httpServer, { clientOrigin }) {
  const io = new Server(httpServer, {
    cors: {
      origin: parseAllowedOrigins(clientOrigin),
      credentials: true,
    },
  });

  ioInstance = io;

  const staffNs = io.of('/staff');
  staffNs.use(async (socket, next) => {
    try {
      const { user, location } = await authenticateStaffHandshake(socket);
      socket.data.user = {
        id: user._id.toString(),
        role: user.role,
        locationId: user.locationId ? user.locationId.toString() : null,
      };
      socket.data.locationId = location._id.toString();
      socket.data.locationCode = location.code;
      next();
    } catch (err) {
      next(new Error(err?.message === 'UNAUTHORIZED' ? 'UNAUTHORIZED' : 'UNAUTHORIZED'));
    }
  });

  staffNs.on('connection', (socket) => {
    const defaultRoom = staffLocationRoom(socket.data.locationId);
    socket.join(defaultRoom);

    socket.on('join:location', (payload, ack) => {
      const requestedId = payload?.locationId;
      if (
        !isAuthorizedForLocationRoom(
          socket.data.user,
          socket.data.locationId,
          requestedId
        )
      ) {
        if (typeof ack === 'function') {
          ack({ ok: false, error: 'FORBIDDEN' });
        }
        return;
      }

      const room = staffLocationRoom(requestedId);
      socket.join(room);
      if (typeof ack === 'function') {
        ack({ ok: true, room });
      }
    });
  });

  const boardNs = io.of('/board');
  boardNs.on('connection', async (socket) => {
    try {
      const location = await Location.findOne({ isActive: true }).sort({
        createdAt: 1,
      });
      if (location) {
        socket.join(boardLocationRoom(location.code));
      }
    } catch {
      // Ignore connection room-join lookup failure; client will still use REST snapshot.
    }

    socket.on('join:board', async (payload, ack) => {
      try {
        const code =
          typeof payload?.locationCode === 'string'
            ? payload.locationCode.trim().toUpperCase()
            : '';
        if (!code) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'INVALID_LOCATION' });
          }
          return;
        }
        const location = await Location.findOne({ code, isActive: true });
        if (!location) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'LOCATION_NOT_FOUND' });
          }
          return;
        }
        const room = boardLocationRoom(location.code);
        socket.join(room);
        if (typeof ack === 'function') {
          ack({ ok: true });
        }
      } catch {
        if (typeof ack === 'function') {
          ack({ ok: false, error: 'JOIN_FAILED' });
        }
      }
    });
  });

  return io;
}

export function emitStaffEvent(locationId, eventName, payload = {}) {
  if (!ioInstance || !locationId) return;
  ioInstance
    .of('/staff')
    .to(staffLocationRoom(locationId))
    .emit(eventName, {
      ...payload,
      timestamp: new Date().toISOString(),
    });
}

export function emitBoardUpdated(locationCode) {
  if (!ioInstance || !locationCode) return;
  ioInstance
    .of('/board')
    .to(boardLocationRoom(locationCode))
    .emit('board:updated', {
      timestamp: new Date().toISOString(),
    });
}

export async function emitQueueSyncEvents({
  locationId,
  locationCode,
  staffEvent,
  staffPayload = {},
  updateBoard = true,
}) {
  let code = locationCode;
  if (updateBoard && !code && locationId) {
    const loc = await Location.findById(locationId).select('code');
    code = loc?.code;
  }

  if (staffEvent && locationId) {
    emitStaffEvent(locationId, staffEvent, staffPayload);
  }

  if (updateBoard && code) {
    emitBoardUpdated(code);
  }
}
