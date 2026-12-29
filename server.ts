import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { randomSeed } from './src/game/maze';
import {
  applyRoomMove,
  AuthoritativeRoom,
  createAuthoritativeRoom,
  generateRoomCode,
  isValidRoomCode,
  joinAuthoritativeRoom,
  normalizeRoomCode,
  resetRoomRace,
  toRoomSnapshot,
} from './src/game/roomLogic';
import { DifficultyId, Direction } from './src/game/types';

const PORT = Number(process.env.PORT) || 3000;
const VALID_DIFFICULTIES = new Set<DifficultyId>(['easy', 'medium', 'hard']);
const VALID_DIRECTIONS = new Set<Direction>(['up', 'right', 'down', 'left']);

interface ClientMeta {
  ws: WebSocket;
  roomCode: string | null;
  slot: 1 | 2 | null;
}

const rooms = new Map<string, AuthoritativeRoom>();
const roomSockets = new Map<string, Set<WebSocket>>();
const clients = new Map<WebSocket, ClientMeta>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomState(room: AuthoritativeRoom, extra?: Record<string, unknown>): void {
  const peers = roomSockets.get(room.code);
  if (!peers) return;
  const snapshot = toRoomSnapshot(room);
  const message = JSON.stringify({
    type: 'room:state',
    room: snapshot,
    ...extra,
  });
  for (const peer of peers) {
    if (peer.readyState === WebSocket.OPEN) {
      peer.send(message);
    }
  }
}

function detachClientFromRoom(meta: ClientMeta): void {
  if (!meta.roomCode) return;
  const code = meta.roomCode;
  const slot = meta.slot;
  meta.roomCode = null;
  meta.slot = null;

  const peers = roomSockets.get(code);
  if (peers) {
    peers.delete(meta.ws);
    if (peers.size === 0) {
      roomSockets.delete(code);
    }
  }

  const room = rooms.get(code);
  if (room && slot) {
    const p = room.players[slot];
    if (p) {
      p.connected = false;
    }
    room.updatedAtMs = Date.now();
    broadcastRoomState(room, { event: 'player:left', slot });

    // Remove empty room if both disconnected
    const anyConnected =
      Boolean(room.players[1]?.connected) || Boolean(room.players[2]?.connected);
    if (!anyConnected) {
      rooms.delete(code);
      roomSockets.delete(code);
    }
  }
}

function attachClientToRoom(meta: ClientMeta, code: string, slot: 1 | 2): void {
  detachClientFromRoom(meta);
  meta.roomCode = code;
  meta.slot = slot;
  if (!roomSockets.has(code)) {
    roomSockets.set(code, new Set());
  }
  roomSockets.get(code)!.add(meta.ws);
}

// Periodically prune stale rooms (> 30 minutes idle)
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.updatedAtMs < cutoff) {
      rooms.delete(code);
      roomSockets.delete(code);
    }
  }
}, 5 * 60 * 1000).unref();

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  // Lightweight health/info check for room existence
  app.get('/api/rooms/:code', (req, res) => {
    const code = normalizeRoomCode(String(req.params.code || ''));
    if (!isValidRoomCode(code)) {
      res.status(400).json({ error: 'Invalid room code format.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ room: toRoomSnapshot(room) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const meta: ClientMeta = { ws, roomCode: null, slot: null };
    clients.set(ws, meta);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(String(raw));
        if (!parsed || typeof parsed !== 'object') return;
        msg = parsed as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'room:error', error: 'Invalid message format.' });
        return;
      }

      const type = String(msg.type || '');

      if (type === 'room:create') {
        const diffRaw = String(msg.difficulty || 'medium') as DifficultyId;
        const difficulty: DifficultyId = VALID_DIFFICULTIES.has(diffRaw)
          ? diffRaw
          : 'medium';
        const code = generateRoomCode(new Set(rooms.keys()));
        const seed = randomSeed();
        const room = createAuthoritativeRoom(code, difficulty, seed);
        rooms.set(code, room);
        attachClientToRoom(meta, code, 1);

        sendJson(ws, {
          type: 'room:joined',
          code,
          slot: 1,
          room: toRoomSnapshot(room),
        });
        return;
      }

      if (type === 'room:join') {
        const code = normalizeRoomCode(String(msg.code || ''));
        if (!isValidRoomCode(code)) {
          sendJson(ws, {
            type: 'room:error',
            error: 'Enter a valid 4-letter room code.',
          });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'room:error',
            error: `Room ${code} was not found.`,
          });
          return;
        }

        const joined = joinAuthoritativeRoom(room);
        if (!joined.ok) {
          sendJson(ws, { type: 'room:error', error: joined.error });
          return;
        }

        attachClientToRoom(meta, code, joined.slot);
        sendJson(ws, {
          type: 'room:joined',
          code,
          slot: joined.slot,
          room: toRoomSnapshot(room),
        });
        broadcastRoomState(room, { event: 'player:joined', slot: joined.slot });
        return;
      }

      if (type === 'room:move') {
        if (!meta.roomCode || !meta.slot) return;
        const dir = String(msg.dir || '') as Direction;
        if (!VALID_DIRECTIONS.has(dir)) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;

        const res = applyRoomMove(room, meta.slot, dir);
        if (res.moved) {
          broadcastRoomState(room, {
            event: res.finished ? 'race:finished' : 'player:moved',
            slot: meta.slot,
          });
        }
        return;
      }

      if (type === 'room:rematch' || type === 'room:new-maze') {
        if (!meta.roomCode || !meta.slot) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        const diffRaw = String(msg.difficulty || room.difficulty) as DifficultyId;
        const difficulty: DifficultyId = VALID_DIFFICULTIES.has(diffRaw)
          ? diffRaw
          : room.difficulty;
        const nextSeed = type === 'room:new-maze' ? randomSeed() : room.seed;
        resetRoomRace(room, nextSeed, difficulty);
        broadcastRoomState(room, { event: type });
        return;
      }

      if (type === 'room:leave') {
        detachClientFromRoom(meta);
        sendJson(ws, { type: 'room:left' });
      }
    });

    ws.on('close', () => {
      detachClientFromRoom(meta);
      clients.delete(ws);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Maze Race server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
