import test from 'node:test';
import assert from 'node:assert/strict';
import { canMove, generateMaze } from './maze';
import { isValidPath, runAStar, runBFS, runDFS, solveMaze } from './pathfinding';
import {
  createInitialScoreboard,
  formatTime,
  recordOutcome,
  resolveWinner,
  speedSliderToRates,
} from './engine';
import { DIFFICULTY_LIST } from './types';

test('generated mazes have closed borders, symmetric walls, and correct dimensions', () => {
  for (const cfg of DIFFICULTY_LIST) {
    const maze = generateMaze(cfg.id, 12345 + cfg.rows);
    assert.equal(maze.rows, cfg.rows);
    assert.equal(maze.cols, cfg.cols);

    for (let r = 0; r < maze.rows; r++) {
      for (let c = 0; c < maze.cols; c++) {
        const cell = maze.cells[r][c];
        if (r === 0) assert.equal(cell.walls.top, true, 'top border closed');
        if (r === maze.rows - 1) assert.equal(cell.walls.bottom, true, 'bottom border closed');
        if (c === 0) assert.equal(cell.walls.left, true, 'left border closed');
        if (c === maze.cols - 1) assert.equal(cell.walls.right, true, 'right border closed');

        if (c + 1 < maze.cols) {
          assert.equal(
            cell.walls.right,
            maze.cells[r][c + 1].walls.left,
            `horizontal wall symmetry at (${r},${c})`
          );
        }
        if (r + 1 < maze.rows) {
          assert.equal(
            cell.walls.bottom,
            maze.cells[r + 1][c].walls.top,
            `vertical wall symmetry at (${r},${c})`
          );
        }
      }
    }
  }
});

test('canMove prevents crossing outer boundaries and closed walls', () => {
  const maze = generateMaze('easy', 777);
  assert.equal(canMove(maze, { r: 0, c: 0 }, 'up'), false);
  assert.equal(canMove(maze, { r: 0, c: 0 }, 'left'), false);
  assert.equal(canMove(maze, { r: maze.rows - 1, c: maze.cols - 1 }, 'down'), false);
  assert.equal(canMove(maze, { r: maze.rows - 1, c: maze.cols - 1 }, 'right'), false);
});

test('BFS, DFS, and A* find valid contiguous paths across all difficulties', () => {
  for (const cfg of DIFFICULTY_LIST) {
    for (let seed = 101; seed <= 105; seed++) {
      const maze = generateMaze(cfg.id, seed * 31);
      for (const alg of ['bfs', 'dfs', 'astar'] as const) {
        const res = solveMaze(maze, alg);
        assert.ok(res.exploredOrder.length > 0, `${alg} explored cells`);
        assert.equal(isValidPath(maze, res.path), true, `${alg} returned valid path`);
      }
    }
  }
});

test('BFS and A* always agree on optimal shortest path length and A* is never worse than DFS', () => {
  let astarTotalExplored = 0;
  let bfsTotalExplored = 0;

  for (let seed = 1; seed <= 25; seed++) {
    const maze = generateMaze('medium', seed * 997);
    const bfs = runBFS(maze);
    const astar = runAStar(maze);
    const dfs = runDFS(maze);

    assert.equal(
      astar.path.length,
      bfs.path.length,
      `A* length (${astar.path.length}) must equal BFS optimal length (${bfs.path.length}) for seed ${seed}`
    );
    assert.ok(
      dfs.path.length >= bfs.path.length,
      'DFS cannot be shorter than optimal BFS path'
    );

    astarTotalExplored += astar.exploredOrder.length;
    bfsTotalExplored += bfs.exploredOrder.length;
  }

  assert.ok(
    astarTotalExplored < bfsTotalExplored,
    `A* (${astarTotalExplored}) should explore fewer total nodes than BFS (${bfsTotalExplored})`
  );
});

test('scoreboard outcome tracking and winner resolution', () => {
  let board = createInitialScoreboard();
  board = recordOutcome(board, 'player');
  board = recordOutcome(board, 'ai');
  board = recordOutcome(board, 'ai');
  board = recordOutcome(board, 'tie');

  assert.equal(board.playerWins, 1);
  assert.equal(board.aiWins, 2);
  assert.equal(board.ties, 1);
  assert.equal(board.totalRaces, 4);

  assert.equal(resolveWinner(false, false), null);
  assert.equal(resolveWinner(true, false), 'player');
  assert.equal(resolveWinner(false, true), 'ai');
  assert.equal(resolveWinner(true, true), 'tie');
});

test('speed slider mapping increases monotonically and formats time cleanly', () => {
  const slow = speedSliderToRates(1);
  const mid = speedSliderToRates(50);
  const fast = speedSliderToRates(100);

  assert.ok(slow.exploreStepsPerSec < mid.exploreStepsPerSec);
  assert.ok(mid.exploreStepsPerSec < fast.exploreStepsPerSec);
  assert.ok(slow.runnerTilesPerSec < fast.runnerTilesPerSec);

  assert.equal(formatTime(0), '00.0s');
  assert.equal(formatTime(12340), '12.3s');
  assert.equal(formatTime(65400), '1:05.4');
});

test('pathfinding records non-negative computeMs for all three battle algorithms', () => {
  const maze = generateMaze('medium', 4242);
  const results = (['bfs', 'dfs', 'astar'] as const).map((alg) => solveMaze(maze, alg));
  for (const res of results) {
    assert.ok(Number.isFinite(res.computeMs) && res.computeMs >= 0);
    assert.equal(isValidPath(maze, res.path), true);
  }
});

test('wall editor prevents isolating Start/Finish or disconnecting the maze', async () => {
  const { applyWallChange, canSetWall, findNearestInternalWall, getVisibleCellsInRadius } =
    await import('./wallEditor');

  const maze = generateMaze('easy', 5150);
  // Force both walls around Start closed sequentially: at least one must be rejected
  const rightEdge = { r: 0, c: 0, side: 'right' as const };
  const downEdge = { r: 0, c: 0, side: 'bottom' as const };
  applyWallChange(maze, rightEdge, false);
  applyWallChange(maze, downEdge, false);

  assert.equal(applyWallChange(maze, rightEdge, true).ok, true);
  const blocked = canSetWall(maze, downEdge, true);
  assert.equal(blocked.ok, false, 'Must refuse to seal off Start');

  // Same for Finish
  const endR = maze.rows - 1;
  const endC = maze.cols - 1;
  const endLeft = { r: endR, c: endC - 1, side: 'right' as const };
  const endTop = { r: endR - 1, c: endC, side: 'bottom' as const };
  applyWallChange(maze, endLeft, false);
  applyWallChange(maze, endTop, false);
  assert.equal(applyWallChange(maze, endLeft, true).ok, true);
  assert.equal(canSetWall(maze, endTop, true).ok, false, 'Must refuse to seal off Finish');

  // Hit-test finds nearest right wall inside cell (1, 1)
  const hit = findNearestInternalWall(100 + 40 * 1.92, 100 + 40 * 1.5, 100, 100, 40, 11, 11);
  assert.deepEqual(hit, { r: 1, c: 1, side: 'right' });

  // Outer edge cannot be edited
  assert.equal(canSetWall(maze, { r: 0, c: -1, side: 'right' }, true).ok, false);

  // Fog radius covers center and excludes distant corners
  const visible = getVisibleCellsInRadius({ r: 5, c: 5 }, 11, 11, 3);
  assert.equal(visible.has('5,5'), true);
  assert.equal(visible.has('5,8'), true);
  assert.equal(visible.has('0,0'), false);
  assert.equal(visible.has('10,10'), false);
});

test('formatShareSummary includes difficulty, winner, moves, and time', async () => {
  const { formatShareSummary } = await import('./engine');
  const text = formatShareSummary({
    winner: 'player',
    algorithm: 'astar',
    difficulty: 'medium',
    playerMoves: 38,
    playerTimeMs: 14200,
    aiMoves: 29,
    aiPathLength: 33,
    aiExploredCount: 84,
    aiTimeMs: null,
    optimalLength: 33,
    elapsedMs: 14200,
    fogOfWar: true,
  });

  assert.match(text, /Medium \(17×17\)/);
  assert.match(text, /You Won!/);
  assert.match(text, /Moves: 38/);
  assert.match(text, /14\.2s/);
  assert.match(text, /Fog of War/);
});
