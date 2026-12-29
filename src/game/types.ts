export type Direction = 'up' | 'right' | 'down' | 'left';

export type DifficultyId = 'easy' | 'medium' | 'hard';

export type AlgorithmId = 'bfs' | 'dfs' | 'astar';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'race' | 'battle' | 'local2p' | 'online';

export type RaceWinner = 'player' | 'ai' | 'tie' | null;

export type AiStage = 'thinking' | 'racing' | 'finished';

export interface WallEdge {
  r: number;
  c: number;
  side: 'right' | 'bottom';
}

export interface Coord {
  r: number;
  c: number;
}

export interface Cell {
  r: number;
  c: number;
  walls: {
    top: boolean;
    right: boolean;
    bottom: boolean;
    left: boolean;
  };
}

export interface MazeGrid {
  rows: number;
  cols: number;
  cells: Cell[][];
  start: Coord;
  end: Coord;
  seed: number;
  difficulty: DifficultyId;
}

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  sizeLabel: string;
  rows: number;
  cols: number;
  braidRatio: number;
}

export interface AlgorithmInfo {
  id: AlgorithmId;
  label: string;
  shortName: string;
  explanation: string;
}

export interface PathfindingResult {
  algorithm: AlgorithmId;
  exploredOrder: Coord[];
  path: Coord[];
  computeMs: number;
}

export interface BattleEntry {
  algorithm: AlgorithmId;
  stage: AiStage;
  exploredCount: number;
  totalExplored: number;
  pathLength: number;
  computeMs: number;
  runnerMoves: number;
  finishOrder: number | null;
}

export interface Scoreboard {
  playerWins: number;
  aiWins: number;
  ties: number;
  totalRaces: number;
}

export interface RaceSummary {
  winner: Exclude<RaceWinner, null>;
  algorithm: AlgorithmId;
  difficulty: DifficultyId;
  playerMoves: number;
  playerTimeMs: number | null;
  aiMoves: number;
  aiPathLength: number;
  aiExploredCount: number;
  aiTimeMs: number | null;
  optimalLength: number;
  elapsedMs: number;
  fogOfWar?: boolean;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    sizeLabel: '11×11',
    rows: 11,
    cols: 11,
    braidRatio: 0.14,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    sizeLabel: '17×17',
    rows: 17,
    cols: 17,
    braidRatio: 0.11,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    sizeLabel: '23×23',
    rows: 23,
    cols: 23,
    braidRatio: 0.09,
  },
};

export const DIFFICULTY_LIST: DifficultyConfig[] = [
  DIFFICULTIES.easy,
  DIFFICULTIES.medium,
  DIFFICULTIES.hard,
];

export const ALGORITHMS: Record<AlgorithmId, AlgorithmInfo> = {
  bfs: {
    id: 'bfs',
    label: 'BFS',
    shortName: 'Breadth-First',
    explanation:
      'BFS explores the maze outward in even rings from the start, guaranteeing the shortest possible route.',
  },
  dfs: {
    id: 'dfs',
    label: 'DFS',
    shortName: 'Depth-First',
    explanation:
      'DFS charges down one corridor as far as it can go before backtracking, often finding a quick but winding detour.',
  },
  astar: {
    id: 'astar',
    label: 'A*',
    shortName: 'Shortest Path',
    explanation:
      'A* scores every open path by distance traveled plus straight-line closeness to the exit so it heads straight for the goal.',
  },
};

export const ALGORITHM_LIST: AlgorithmInfo[] = [
  ALGORITHMS.bfs,
  ALGORITHMS.dfs,
  ALGORITHMS.astar,
];

export const DIRECTION_DELTAS: Record<Direction, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  right: { dr: 0, dc: 1 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
};

export function coordKey(c: Coord): string {
  return `${c.r},${c.c}`;
}

export function coordsEqual(a: Coord, b: Coord): boolean {
  return a.r === b.r && a.c === b.c;
}
