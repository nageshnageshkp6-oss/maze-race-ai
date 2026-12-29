import { getOpenNeighbors } from './maze';
import {
  AlgorithmId,
  Coord,
  coordKey,
  coordsEqual,
  MazeGrid,
  PathfindingResult,
} from './types';

function reconstructPath(
  cameFrom: Map<string, Coord>,
  start: Coord,
  end: Coord
): Coord[] {
  const path: Coord[] = [];
  let current: Coord | undefined = end;
  const startKey = coordKey(start);

  while (current) {
    path.push(current);
    if (coordKey(current) === startKey) break;
    current = cameFrom.get(coordKey(current));
  }

  path.reverse();
  if (path.length === 0 || !coordsEqual(path[0], start)) {
    return [];
  }
  return path;
}

export function manhattan(a: Coord, b: Coord): number {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function runBFS(maze: MazeGrid): PathfindingResult {
  const t0 = nowMs();
  const queue: Coord[] = [maze.start];
  let head = 0;
  const visited = new Set<string>([coordKey(maze.start)]);
  const cameFrom = new Map<string, Coord>();
  const exploredOrder: Coord[] = [];

  while (head < queue.length) {
    const current = queue[head++];
    exploredOrder.push(current);

    if (coordsEqual(current, maze.end)) {
      return {
        algorithm: 'bfs',
        exploredOrder,
        path: reconstructPath(cameFrom, maze.start, maze.end),
        computeMs: Math.max(0, nowMs() - t0),
      };
    }

    for (const next of getOpenNeighbors(maze, current)) {
      const key = coordKey(next);
      if (!visited.has(key)) {
        visited.add(key);
        cameFrom.set(key, current);
        queue.push(next);
      }
    }
  }

  return {
    algorithm: 'bfs',
    exploredOrder,
    path: [],
    computeMs: Math.max(0, nowMs() - t0),
  };
}

export function runDFS(maze: MazeGrid): PathfindingResult {
  const t0 = nowMs();
  // Bias DFS push order slightly so it dives boldly down corridors (and often takes scenic detours)
  const stack: Coord[] = [maze.start];
  const visited = new Set<string>();
  const cameFrom = new Map<string, Coord>();
  const exploredOrder: Coord[] = [];

  while (stack.length > 0) {
    const current = stack.pop()!;
    const currentKey = coordKey(current);
    if (visited.has(currentKey)) continue;
    visited.add(currentKey);
    exploredOrder.push(current);

    if (coordsEqual(current, maze.end)) {
      return {
        algorithm: 'dfs',
        exploredOrder,
        path: reconstructPath(cameFrom, maze.start, maze.end),
        computeMs: Math.max(0, nowMs() - t0),
      };
    }

    const neighbors = getOpenNeighbors(maze, current);
    for (let i = 0; i < neighbors.length; i++) {
      const next = neighbors[i];
      const nextKey = coordKey(next);
      if (!visited.has(nextKey)) {
        if (!cameFrom.has(nextKey)) {
          cameFrom.set(nextKey, current);
        }
        stack.push(next);
      }
    }
  }

  return {
    algorithm: 'dfs',
    exploredOrder,
    path: [],
    computeMs: Math.max(0, nowMs() - t0),
  };
}

interface AStarNode {
  coord: Coord;
  g: number;
  f: number;
  h: number;
  order: number;
}

export function runAStar(maze: MazeGrid): PathfindingResult {
  const t0 = nowMs();
  const startKey = coordKey(maze.start);
  const startH = manhattan(maze.start, maze.end);
  const open: AStarNode[] = [
    { coord: maze.start, g: 0, f: startH, h: startH, order: 0 },
  ];
  const gScore = new Map<string, number>([[startKey, 0]]);
  const closed = new Set<string>();
  const cameFrom = new Map<string, Coord>();
  const exploredOrder: Coord[] = [];
  let seq = 1;

  while (open.length > 0) {
    // Select lowest f; tie-break by lowest h (greedy progress toward finish), then LIFO order
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i];
      const b = open[bestIdx];
      if (
        a.f < b.f ||
        (a.f === b.f && a.h < b.h) ||
        (a.f === b.f && a.h === b.h && a.order > b.order)
      ) {
        bestIdx = i;
      }
    }

    const currentNode = open.splice(bestIdx, 1)[0];
    const currentKey = coordKey(currentNode.coord);
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);
    exploredOrder.push(currentNode.coord);

    if (coordsEqual(currentNode.coord, maze.end)) {
      return {
        algorithm: 'astar',
        exploredOrder,
        path: reconstructPath(cameFrom, maze.start, maze.end),
        computeMs: Math.max(0, nowMs() - t0),
      };
    }

    for (const next of getOpenNeighbors(maze, currentNode.coord)) {
      const nextKey = coordKey(next);
      if (closed.has(nextKey)) continue;

      const tentativeG = currentNode.g + 1;
      const prevG = gScore.get(nextKey);
      if (prevG === undefined || tentativeG < prevG) {
        gScore.set(nextKey, tentativeG);
        cameFrom.set(nextKey, currentNode.coord);
        const h = manhattan(next, maze.end);
        open.push({
          coord: next,
          g: tentativeG,
          h,
          f: tentativeG + h,
          order: seq++,
        });
      }
    }
  }

  return {
    algorithm: 'astar',
    exploredOrder,
    path: [],
    computeMs: Math.max(0, nowMs() - t0),
  };
}

export function solveMaze(maze: MazeGrid, algorithm: AlgorithmId): PathfindingResult {
  switch (algorithm) {
    case 'bfs':
      return runBFS(maze);
    case 'dfs':
      return runDFS(maze);
    case 'astar':
      return runAStar(maze);
  }
}

export function isValidPath(maze: MazeGrid, path: Coord[]): boolean {
  if (path.length === 0) return false;
  if (!coordsEqual(path[0], maze.start)) return false;
  if (!coordsEqual(path[path.length - 1], maze.end)) return false;

  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const neighbors = getOpenNeighbors(maze, a);
    if (!neighbors.some((n) => coordsEqual(n, b))) {
      return false;
    }
  }
  return true;
}
