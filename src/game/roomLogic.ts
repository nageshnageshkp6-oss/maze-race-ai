import { canMove, generateMaze, stepInDirection } from './maze';
import { Coord, coordsEqual, DifficultyId, Direction, MazeGrid } from './types';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export interface RoomPlayerSnapshot {
  slot: 1 | 2;
  pos: Coord;
  moves: number;
  connected: boolean;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface OnlineRoomSnapshot {
  code: string;
  difficulty: DifficultyId;
  seed: number;
  status: 'waiting' | 'racing' | 'finished';
  winnerSlot: 1 | 2 | null;
  elapsedMs: number;
  players: {
    1: RoomPlayerSnapshot | null;
    2: RoomPlayerSnapshot | null;
  };
}

export function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
      code += ROOM_CODE_ALPHABET[idx];
    }
    if (!existing.has(code)) return code;
  }
  return 'MAZE';
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z]{4}$/.test(code);
}

export interface AuthoritativeRoom {
  code: string;
  difficulty: DifficultyId;
  seed: number;
  maze: MazeGrid;
  status: 'waiting' | 'racing' | 'finished';
  winnerSlot: 1 | 2 | null;
  startedAtMs: number | null;
  finishedAtMs: number | null;
  players: {
    1: RoomPlayerSnapshot | null;
    2: RoomPlayerSnapshot | null;
  };
  updatedAtMs: number;
}

export function createAuthoritativeRoom(
  code: string,
  difficulty: DifficultyId,
  seed: number,
  nowMs = Date.now()
): AuthoritativeRoom {
  const maze = generateMaze(difficulty, seed);
  return {
    code,
    difficulty,
    seed,
    maze,
    status: 'waiting',
    winnerSlot: null,
    startedAtMs: null,
    finishedAtMs: null,
    players: {
      1: {
        slot: 1,
        pos: { ...maze.start },
        moves: 0,
        connected: true,
        finished: false,
        finishTimeMs: null,
      },
      2: null,
    },
    updatedAtMs: nowMs,
  };
}

export function joinAuthoritativeRoom(
  room: AuthoritativeRoom,
  nowMs = Date.now()
): { ok: true; slot: 1 | 2 } | { ok: false; error: string } {
  room.updatedAtMs = nowMs;

  if (!room.players[1]) {
    room.players[1] = {
      slot: 1,
      pos: { ...room.maze.start },
      moves: 0,
      connected: true,
      finished: false,
      finishTimeMs: null,
    };
    return { ok: true, slot: 1 };
  }

  if (!room.players[2]) {
    room.players[2] = {
      slot: 2,
      pos: { ...room.maze.start },
      moves: 0,
      connected: true,
      finished: false,
      finishTimeMs: null,
    };
    // Start race immediately when 2nd player joins
    resetRoomRace(room, room.seed, room.difficulty, nowMs);
    return { ok: true, slot: 2 };
  }

  // Reclaim disconnected slot if one dropped
  if (!room.players[1].connected) {
    room.players[1].connected = true;
    return { ok: true, slot: 1 };
  }
  if (!room.players[2].connected) {
    room.players[2].connected = true;
    return { ok: true, slot: 2 };
  }

  return { ok: false, error: 'Room is full (2 players max).' };
}

export function resetRoomRace(
  room: AuthoritativeRoom,
  seed: number,
  difficulty: DifficultyId,
  nowMs = Date.now()
): void {
  room.difficulty = difficulty;
  room.seed = seed;
  room.maze = generateMaze(difficulty, seed);
  room.winnerSlot = null;
  room.finishedAtMs = null;
  room.updatedAtMs = nowMs;

  const hasBoth = Boolean(room.players[1] && room.players[2]);
  room.status = hasBoth ? 'racing' : 'waiting';
  room.startedAtMs = hasBoth ? nowMs : null;

  for (const slot of [1, 2] as const) {
    const p = room.players[slot];
    if (p) {
      p.pos = { ...room.maze.start };
      p.moves = 0;
      p.finished = false;
      p.finishTimeMs = null;
    }
  }
}

export function applyRoomMove(
  room: AuthoritativeRoom,
  slot: 1 | 2,
  dir: Direction,
  nowMs = Date.now()
): { moved: boolean; finished: boolean } {
  if (room.status !== 'racing') return { moved: false, finished: false };
  const player = room.players[slot];
  if (!player || player.finished) return { moved: false, finished: false };

  if (!canMove(room.maze, player.pos, dir)) {
    return { moved: false, finished: false };
  }

  player.pos = stepInDirection(player.pos, dir);
  player.moves += 1;
  room.updatedAtMs = nowMs;

  if (coordsEqual(player.pos, room.maze.end)) {
    player.finished = true;
    player.finishTimeMs = room.startedAtMs ? Math.max(0, nowMs - room.startedAtMs) : 0;
    room.status = 'finished';
    room.winnerSlot = slot;
    room.finishedAtMs = nowMs;
    return { moved: true, finished: true };
  }

  return { moved: true, finished: false };
}

export function toRoomSnapshot(
  room: AuthoritativeRoom,
  nowMs = Date.now()
): OnlineRoomSnapshot {
  let elapsedMs = 0;
  if (room.startedAtMs !== null) {
    const endMs = room.finishedAtMs ?? nowMs;
    elapsedMs = Math.max(0, endMs - room.startedAtMs);
  }
  return {
    code: room.code,
    difficulty: room.difficulty,
    seed: room.seed,
    status: room.status,
    winnerSlot: room.winnerSlot,
    elapsedMs,
    players: {
      1: room.players[1] ? { ...room.players[1], pos: { ...room.players[1].pos } } : null,
      2: room.players[2] ? { ...room.players[2], pos: { ...room.players[2].pos } } : null,
    },
  };
}
