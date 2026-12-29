import { getOpenNeighbors } from './maze';
import { runBFS } from './pathfinding';
import { coordKey, MazeGrid, WallEdge } from './types';

export function wallEdgeKey(edge: WallEdge): string {
  return `${edge.r},${edge.c},${edge.side}`;
}

export function wallEdgesEqual(a: WallEdge | null, b: WallEdge | null): boolean {
  if (!a || !b) return a === b;
  return a.r === b.r && a.c === b.c && a.side === b.side;
}

export function getWallState(maze: MazeGrid, edge: WallEdge): boolean {
  const cell = maze.cells[edge.r]?.[edge.c];
  if (!cell) return true;
  return edge.side === 'right' ? cell.walls.right : cell.walls.bottom;
}

export function isEdgeInBounds(maze: MazeGrid, edge: WallEdge): boolean {
  if (edge.side === 'right') {
    return edge.r >= 0 && edge.r < maze.rows && edge.c >= 0 && edge.c < maze.cols - 1;
  }
  return edge.r >= 0 && edge.r < maze.rows - 1 && edge.c >= 0 && edge.c < maze.cols;
}

function setWallFlag(maze: MazeGrid, edge: WallEdge, closed: boolean): void {
  if (edge.side === 'right') {
    maze.cells[edge.r][edge.c].walls.right = closed;
    maze.cells[edge.r][edge.c + 1].walls.left = closed;
  } else {
    maze.cells[edge.r][edge.c].walls.bottom = closed;
    maze.cells[edge.r + 1][edge.c].walls.top = closed;
  }
}

/**
 * Checks whether toggling an internal wall keeps the maze valid:
 * - Never modifies outer border walls
 * - Removing a wall is always allowed
 * - Adding a wall is allowed only if Start and Finish each keep >= 1 open exit
 *   and a solvable path still connects Start to Finish.
 */
export function canSetWall(
  maze: MazeGrid,
  edge: WallEdge,
  closed: boolean
): { ok: boolean; reason?: string } {
  if (!isEdgeInBounds(maze, edge)) {
    return { ok: false, reason: 'Outer border walls cannot be edited.' };
  }
  if (!closed) {
    return { ok: true };
  }

  const prev = getWallState(maze, edge);
  if (prev === closed) {
    return { ok: true };
  }

  // Temporarily test closure and restore immediately
  setWallFlag(maze, edge, true);
  const startOpen = getOpenNeighbors(maze, maze.start).length > 0;
  const endOpen = getOpenNeighbors(maze, maze.end).length > 0;
  const reachable = startOpen && endOpen && runBFS(maze).path.length > 0;
  setWallFlag(maze, edge, prev);

  if (!startOpen || !endOpen) {
    return { ok: false, reason: "Can't block Start or Finish." };
  }
  if (!reachable) {
    return { ok: false, reason: 'Start and Finish must stay connected.' };
  }
  return { ok: true };
}

/**
 * Applies a validated wall change directly and bumps the cache version via seed.
 */
export function applyWallChange(
  maze: MazeGrid,
  edge: WallEdge,
  closed: boolean
): { changed: boolean; ok: boolean; reason?: string } {
  const check = canSetWall(maze, edge, closed);
  if (!check.ok) {
    return { changed: false, ok: false, reason: check.reason };
  }
  if (getWallState(maze, edge) === closed) {
    return { changed: false, ok: true };
  }
  setWallFlag(maze, edge, closed);
  // Bump seed so offscreen static maze cache cleanly redraws modified walls
  maze.seed = (maze.seed + 1) | 0;
  return { changed: true, ok: true };
}

/**
 * Maps a canvas-local CSS pixel position into the nearest internal wall edge.
 */
export function findNearestInternalWall(
  px: number,
  py: number,
  ox: number,
  oy: number,
  cellSize: number,
  rows: number,
  cols: number
): WallEdge | null {
  const boardW = cols * cellSize;
  const boardH = rows * cellSize;
  if (px < ox || py < oy || px > ox + boardW || py > oy + boardH) {
    return null;
  }

  const fx = (px - ox) / cellSize;
  const fy = (py - oy) / cellSize;
  const c = Math.min(cols - 1, Math.max(0, Math.floor(fx)));
  const r = Math.min(rows - 1, Math.max(0, Math.floor(fy)));

  const localX = fx - c; // 0..1
  const localY = fy - r; // 0..1

  const candidates: Array<{ edge: WallEdge; dist: number }> = [];

  if (c < cols - 1) {
    candidates.push({ edge: { r, c, side: 'right' }, dist: 1 - localX });
  }
  if (c > 0) {
    candidates.push({ edge: { r, c: c - 1, side: 'right' }, dist: localX });
  }
  if (r < rows - 1) {
    candidates.push({ edge: { r, c, side: 'bottom' }, dist: 1 - localY });
  }
  if (r > 0) {
    candidates.push({ edge: { r: r - 1, c, side: 'bottom' }, dist: localY });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.dist - b.dist);

  // Comfortable grab zone near any wall (within 32% of a cell width)
  if (candidates[0].dist > 0.34) return null;
  return candidates[0].edge;
}

/**
 * Computes set of cell keys for quick fog/visibility checks in unit tests.
 */
export function getVisibleCellsInRadius(
  center: { r: number; c: number },
  rows: number,
  cols: number,
  radius = 3
): Set<string> {
  const visible = new Set<string>();
  const r2 = radius * radius;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dr = r - center.r;
      const dc = c - center.c;
      if (dr * dr + dc * dc <= r2) {
        visible.add(coordKey({ r, c }));
      }
    }
  }
  return visible;
}
