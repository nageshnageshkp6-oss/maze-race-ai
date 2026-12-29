import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampStake,
  createInitialPredictionState,
  getDynamicMultipliers,
  placePredictionStake,
  REFILL_AMOUNT,
  refillCoins,
  settlePrediction,
  STARTING_COINS,
} from './predictions';
import {
  applyRoomMove,
  createAuthoritativeRoom,
  generateRoomCode,
  isValidRoomCode,
  joinAuthoritativeRoom,
  normalizeRoomCode,
  resetRoomRace,
} from './roomLogic';
import { getOpenNeighbors } from './maze';

test('prediction economy starts at 500 coins, settles wins/losses, tracks streak, and refills at 0', () => {
  let state = createInitialPredictionState();
  assert.equal(state.coins, STARTING_COINS);
  assert.equal(state.coins, 500);

  const initialMult = getDynamicMultipliers(state.algoWins);
  assert.equal(initialMult.astar, 1.4);
  assert.equal(initialMult.bfs, 1.8);
  assert.equal(initialMult.dfs, 3.0);

  // Stake 100 on BFS and win
  const afterStake = placePredictionStake(state, 100);
  assert.equal(afterStake.coins, 400);
  const win = settlePrediction(afterStake, 'bfs', 'bfs', 100, initialMult.bfs);
  assert.equal(win.won, true);
  assert.equal(win.payout, 180);
  assert.equal(win.nextState.coins, 580);
  assert.equal(win.nextState.currentStreak, 1);
  assert.equal(win.nextState.bestStreak, 1);

  // Stake 580 on DFS and lose -> balance hits 0, streak resets, bestStreak remains 1
  const broke = placePredictionStake(win.nextState, 580);
  assert.equal(broke.coins, 0);
  const loss = settlePrediction(broke, 'dfs', 'astar', 580, 3.0);
  assert.equal(loss.won, false);
  assert.equal(loss.nextState.coins, 0);
  assert.equal(loss.nextState.currentStreak, 0);
  assert.equal(loss.nextState.bestStreak, 1);

  // Refill adds +200 only when at 0
  const refilled = refillCoins(loss.nextState);
  assert.equal(refilled.coins, REFILL_AMOUNT);
  assert.equal(refillCoins(refilled).coins, REFILL_AMOUNT);

  // Stake clamp safety
  assert.equal(clampStake(999, 150), 150);
  assert.equal(clampStake(-20, 150), 0);
});

test('dynamic multipliers lower payout for frequent winners and raise it for underdogs', () => {
  const afterManyAstarWins = getDynamicMultipliers({ astar: 12, bfs: 1, dfs: 0 });
  const afterManyDfsWins = getDynamicMultipliers({ astar: 0, bfs: 1, dfs: 8 });
  assert.ok(afterManyAstarWins.astar < 1.4, 'Frequent A* winner multiplier drops');
  assert.ok(afterManyAstarWins.dfs > 3.0, 'Rare DFS underdog multiplier rises');
  assert.ok(afterManyDfsWins.dfs < 3.0, 'Frequent DFS winner multiplier drops');
});

test('online room codes, join limit, server move validation, and rematch reset work cleanly', () => {
  const code = generateRoomCode(new Set());
  assert.equal(isValidRoomCode(code), true);
  assert.equal(normalizeRoomCode('ab-1cdef'), 'ABCD');

  const room = createAuthoritativeRoom(code, 'easy', 909, 1000);
  assert.equal(room.status, 'waiting');
  assert.ok(room.players[1]);
  assert.equal(room.players[2], null);

  // Second player joins -> race starts automatically
  const j2 = joinAuthoritativeRoom(room, 1500);
  assert.deepEqual(j2, { ok: true, slot: 2 });
  assert.equal(room.status, 'racing');

  // Third player rejected while room is full
  const j3 = joinAuthoritativeRoom(room, 1600);
  assert.equal(j3.ok, false);

  // Legal move for player 1 succeeds, illegal wall move is ignored
  const open = getOpenNeighbors(room.maze, room.maze.start)[0];
  const legalDir =
    open.c > 0 ? 'right' : open.r > 0 ? 'down' : 'left';
  const moved = applyRoomMove(room, 1, legalDir, 1700);
  assert.equal(moved.moved, true);
  assert.equal(room.players[1]!.moves, 1);

  // Attempting to go outside top border is rejected
  const blocked = applyRoomMove(room, 2, 'up', 1750);
  assert.equal(blocked.moved, false);
  assert.equal(room.players[2]!.moves, 0);

  // Rematch resets positions and moves on same seed
  resetRoomRace(room, room.seed, room.difficulty, 2000);
  assert.equal(room.status, 'racing');
  assert.equal(room.players[1]!.moves, 0);
  assert.deepEqual(room.players[1]!.pos, room.maze.start);
});
