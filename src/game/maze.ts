import {
  Cell,
  Coord,
  DIFFICULTIES,
  DifficultyId,
  Direction,
  DIRECTION_DELTAS,
  MazeGrid,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2147483647) + 1;
}

const OPPOSITE_WALL: Record<Direction, keyof Cell['walls']> = {
  up: 'bottom',
  right: 'left',
  down: 'top',
  left: 'right',
};

const DIR_WALL: Record<Direction, keyof Cell['walls']> = {
  up: 'top',
  right: 'right',
  down: 'bottom',
  left: 'left',
};

const ALL_DIRS: Direction[] = ['up', 'right', 'down', 'left'];

export function createEmptyGrid(rows: number, cols: number): Cell[][] {
  const cells: Cell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: Cell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({
        r,
        c,
        walls: { top: true, right: true, bottom: true, left: true },
      });
    }
    cells.push(row);
  }
  return cells;
}

export function removeWallBetween(cells: Cell[][], a: Coord, b: Coord): void {
  const dr = b.r - a.r;
  const dc = b.c - a.c;
  if (dr === -1 && dc === 0) {
    cells[a.r][a.c].walls.top = false;
    cells[b.r][b.c].walls.bottom = false;
  } else if (dr === 1 && dc === 0) {
    cells[a.r][a.c].walls.bottom = false;
    cells[b.r][b.c].walls.top = false;
  } else if (dr === 0 && dc === 1) {
    cells[a.r][a.c].walls.right = false;
    cells[b.r][b.c].walls.left = false;
  } else if (dr === 0 && dc === -1) {
    cells[a.r][a.c].walls.left = false;
    cells[b.r][b.c].walls.right = false;
  }
}

export function generateMaze(
  difficulty: DifficultyId,
  seed: number = randomSeed()
): MazeGrid {
  const config = DIFFICULTIES[difficulty];
  const { rows, cols, braidRatio } = config;
  const rng = mulberry32(seed);
  const cells = createEmptyGrid(rows, cols);
  const visited: boolean[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => false)
  );

  // Iterative recursive backtracker to guarantee full connectivity without stack overflow
  const stack: Coord[] = [{ r: 0, c: 0 }];
  visited[0][0] = true;

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const neighbors: Coord[] = [];

    for (const dir of ALL_DIRS) {
      const { dr, dc } = DIRECTION_DELTAS[dir];
      const nr = current.r + dr;
      const nc = current.c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
        neighbors.push({ r: nr, c: nc });
      }
    }

    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }

    const next = neighbors[Math.floor(rng() * neighbors.length)];
    removeWallBetween(cells, current, next);
    visited[next.r][next.c] = true;
    stack.push(next);
  }

  // Light braiding: selectively remove a fraction of internal walls (prioritizing dead ends)
  // so multiple routes exist, making DFS vs BFS/A* visibly distinct and racing more strategic.
  const wallCandidates: Array<{ a: Coord; b: Coord; deadEndScore: number }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cells[r][c];
      const closedCount =
        (cell.walls.top ? 1 : 0) +
        (cell.walls.right ? 1 : 0) +
        (cell.walls.bottom ? 1 : 0) +
        (cell.walls.left ? 1 : 0);

      if (c + 1 < cols && cell.walls.right) {
        const right = cells[r][c + 1];
        const rightClosed =
          (right.walls.top ? 1 : 0) +
          (right.walls.right ? 1 : 0) +
          (right.walls.bottom ? 1 : 0) +
          (right.walls.left ? 1 : 0);
        wallCandidates.push({
          a: { r, c },
          b: { r, c: c + 1 },
          deadEndScore: closedCount + rightClosed,
        });
      }
      if (r + 1 < rows && cell.walls.bottom) {
        const down = cells[r + 1][c];
        const downClosed =
          (down.walls.top ? 1 : 0) +
          (down.walls.right ? 1 : 0) +
          (down.walls.bottom ? 1 : 0) +
          (down.walls.left ? 1 : 0);
        wallCandidates.push({
          a: { r, c },
          b: { r: r + 1, c },
          deadEndScore: closedCount + downClosed,
        });
      }
    }
  }

  // Shuffle then bias gently toward dead-end openings
  for (let i = wallCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [wallCandidates[i], wallCandidates[j]] = [wallCandidates[j], wallCandidates[i]];
  }
  wallCandidates.sort((x, y) => y.deadEndScore - x.deadEndScore);

  const openingsToCarve = Math.max(2, Math.floor(wallCandidates.length * braidRatio));
  let carved = 0;
  for (const candidate of wallCandidates) {
    if (carved >= openingsToCarve) break;
    // Avoid creating 2x2 completely open squares for cleaner arcade corridors
    if (!wouldCreateOpenQuad(cells, rows, cols, candidate.a, candidate.b)) {
      removeWallBetween(cells, candidate.a, candidate.b);
      carved++;
    }
  }

  return {
    rows,
    cols,
    cells,
    start: { r: 0, c: 0 },
    end: { r: rows - 1, c: cols - 1 },
    seed,
    difficulty,
  };
}

function wouldCreateOpenQuad(
  cells: Cell[][],
  rows: number,
  cols: number,
  a: Coord,
  b: Coord
): boolean {
  // Check any 2x2 block containing both a and b
  const horizontal = a.r === b.r;
  const checkQuad = (tr: number, tc: number): boolean => {
    if (tr < 0 || tc < 0 || tr + 1 >= rows || tc + 1 >= cols) return false;
    const tl = cells[tr][tc];
    const trc = cells[tr][tc + 1];
    const bl = cells[tr + 1][tc];

    const topOpen = !tl.walls.right || (horizontal && a.r === tr && Math.min(a.c, b.c) === tc);
    const botOpen = !bl.walls.right || (horizontal && a.r === tr + 1 && Math.min(a.c, b.c) === tc);
    const leftOpen = !tl.walls.bottom || (!horizontal && a.c === tc && Math.min(a.r, b.r) === tr);
    const rightOpen = !trc.walls.bottom || (!horizontal && a.c === tc + 1 && Math.min(a.r, b.r) === tr);
    return topOpen && botOpen && leftOpen && rightOpen;
  };

  if (horizontal) {
    return checkQuad(a.r - 1, Math.min(a.c, b.c)) || checkQuad(a.r, Math.min(a.c, b.c));
  }
  return checkQuad(Math.min(a.r, b.r), a.c - 1) || checkQuad(Math.min(a.r, b.r), a.c);
}

export function canMove(maze: MazeGrid, pos: Coord, dir: Direction): boolean {
  const { dr, dc } = DIRECTION_DELTAS[dir];
  const nr = pos.r + dr;
  const nc = pos.c + dc;
  if (nr < 0 || nr >= maze.rows || nc < 0 || nc >= maze.cols) return false;
  const wall = DIR_WALL[dir];
  const opposite = OPPOSITE_WALL[dir];
  return !maze.cells[pos.r][pos.c].walls[wall] && !maze.cells[nr][nc].walls[opposite];
}

export function getOpenNeighbors(maze: MazeGrid, pos: Coord): Coord[] {
  const neighbors: Coord[] = [];
  for (const dir of ALL_DIRS) {
    if (canMove(maze, pos, dir)) {
      const { dr, dc } = DIRECTION_DELTAS[dir];
      neighbors.push({ r: pos.r + dr, c: pos.c + dc });
    }
  }
  return neighbors;
}

export function stepInDirection(pos: Coord, dir: Direction): Coord {
  const { dr, dc } = DIRECTION_DELTAS[dir];
  return { r: pos.r + dr, c: pos.c + dc };
}
