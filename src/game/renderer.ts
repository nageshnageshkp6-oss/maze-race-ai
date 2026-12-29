import {
  AiStage,
  AlgorithmId,
  Coord,
  GameMode,
  GamePhase,
  MazeGrid,
  RaceWinner,
  WallEdge,
} from './types';

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface BattleRenderRunner {
  algorithm: AlgorithmId;
  exploredOrder: Coord[];
  exploredCount: number;
  exploredTimestamps: Float32Array;
  stage: AiStage;
  path: Coord[];
  pathReveal: number;
  x: number;
  y: number;
}

export const BATTLE_COLORS: Record<
  AlgorithmId,
  {
    fill: string;
    frontier: string;
    frontierStroke: string;
    pathGlow: string;
    pathCore: string;
    runner: string;
    runnerStroke: string;
    label: string;
    offset: number;
  }
> = {
  bfs: {
    fill: 'rgba(34, 211, 238, 0.14)',
    frontier: 'rgba(34, 211, 238, 0.42)',
    frontierStroke: 'rgba(165, 243, 252, 0.72)',
    pathGlow: 'rgba(34, 211, 238, 0.30)',
    pathCore: '#22D3EE',
    runner: '#22D3EE',
    runnerStroke: '#ECFEFF',
    label: 'BFS',
    offset: -0.14,
  },
  dfs: {
    fill: 'rgba(245, 158, 11, 0.14)',
    frontier: 'rgba(251, 191, 36, 0.44)',
    frontierStroke: 'rgba(254, 243, 199, 0.75)',
    pathGlow: 'rgba(245, 158, 11, 0.30)',
    pathCore: '#FBBF24',
    runner: '#F59E0B',
    runnerStroke: '#FEF3C7',
    label: 'DFS',
    offset: 0.14,
  },
  astar: {
    fill: 'rgba(244, 63, 94, 0.16)',
    frontier: 'rgba(251, 113, 133, 0.46)',
    frontierStroke: 'rgba(255, 228, 230, 0.78)',
    pathGlow: 'rgba(244, 63, 94, 0.32)',
    pathCore: '#FB7185',
    runner: '#F43F5E',
    runnerStroke: '#FFE4E6',
    label: 'A*',
    offset: 0,
  },
};

export interface MazeRenderState {
  maze: MazeGrid;
  mode: GameMode;
  phase: GamePhase;
  winner: RaceWinner;
  nowSec: number;
  // Player smooth coordinates (grid space)
  playerX: number;
  playerY: number;
  playerScaleX: number;
  playerScaleY: number;
  playerTrail: Array<{ r: number; c: number }>;
  // Player 2 / Online opponent coordinates (optional)
  player2X?: number;
  player2Y?: number;
  player2ScaleX?: number;
  player2ScaleY?: number;
  player2Trail?: Array<{ r: number; c: number }>;
  showPlayer2?: boolean;
  // AI Brain exploration (single race mode)
  exploredOrder: Coord[];
  exploredCount: number;
  exploredTimestamps: Float32Array;
  // AI Path & runner (single race mode)
  aiStage: AiStage;
  aiPath: Coord[];
  aiPathReveal: number; // 0..1 progress drawing the path thread
  aiX: number;
  aiY: number;
  aiPathIndex: number;
  // AI vs AI Battle simultaneous runners
  battleRunners?: BattleRenderRunner[];
  // Edit Walls mode
  editMode?: boolean;
  hoveredWall?: WallEdge | null;
  rejectedWall?: { edge: WallEdge; untilSec: number } | null;
  // Fog of War (3-cell visibility radius around player)
  fogOfWar?: boolean;
  // Screen shake (cell fraction)
  shakeX: number;
  shakeY: number;
  // Bump flash on wall hit
  bumpFlash: number;
  // Pooled particles
  particles: Particle[];
}

export interface BoardLayout {
  ox: number;
  oy: number;
  cellSize: number;
  boardW: number;
  boardH: number;
}

export function getMazeBoardLayout(): BoardLayout | null {
  if (!staticCache) return null;
  return {
    ox: staticCache.ox,
    oy: staticCache.oy,
    cellSize: staticCache.cellSize,
    boardW: staticCache.boardW,
    boardH: staticCache.boardH,
  };
}

const MAX_PARTICLES = 96;

export function createParticlePool(): Particle[] {
  const pool: Particle[] = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.3,
      size: 2,
      color: '#22d3ee',
    });
  }
  return pool;
}

export function spawnParticles(
  pool: Particle[],
  cellX: number,
  cellY: number,
  count: number,
  color: string,
  speed = 2.6,
  spread = Math.PI * 2,
  baseAngle = 0
): void {
  let spawned = 0;
  for (let i = 0; i < pool.length && spawned < count; i++) {
    const p = pool[i];
    if (!p.active) {
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.x = cellX;
      p.y = cellY;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = 0.22 + Math.random() * 0.34;
      p.size = 0.08 + Math.random() * 0.09;
      p.color = color;
      spawned++;
    }
  }
}

export function updateParticles(pool: Particle[], dt: number): void {
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;
    p.life += dt;
    if (p.life >= p.maxLife) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.08, dt);
    p.vy *= Math.pow(0.08, dt);
  }
}

interface StaticMazeCache {
  canvas: HTMLCanvasElement;
  seed: number;
  rows: number;
  cols: number;
  width: number;
  height: number;
  ox: number;
  oy: number;
  cellSize: number;
  boardW: number;
  boardH: number;
}

let staticCache: StaticMazeCache | null = null;

function getOrBuildStaticLayer(
  width: number,
  height: number,
  maze: MazeGrid
): StaticMazeCache {
  const { rows, cols, cells, seed } = maze;
  if (
    staticCache &&
    staticCache.seed === seed &&
    staticCache.rows === rows &&
    staticCache.cols === cols &&
    staticCache.width === width &&
    staticCache.height === height
  ) {
    return staticCache;
  }

  const offscreen =
    staticCache && staticCache.width === width && staticCache.height === height
      ? staticCache.canvas
      : document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const octx = offscreen.getContext('2d')!;

  // Deep obsidian arena background
  octx.fillStyle = '#070B14';
  octx.fillRect(0, 0, width, height);

  // Subtle ambient radial spotlight behind the maze
  const cx = width * 0.5;
  const cy = height * 0.5;
  const bgGrad = octx.createRadialGradient(
    cx,
    cy,
    Math.min(width, height) * 0.06,
    cx,
    cy,
    Math.max(width, height) * 0.62
  );
  bgGrad.addColorStop(0, 'rgba(30, 58, 95, 0.28)');
  bgGrad.addColorStop(0.55, 'rgba(17, 24, 39, 0.14)');
  bgGrad.addColorStop(1, 'rgba(7, 11, 20, 0)');
  octx.fillStyle = bgGrad;
  octx.fillRect(0, 0, width, height);

  // Fit maze grid inside canvas with comfortable safe margin
  const pad = Math.max(18, Math.min(width, height) * 0.065);
  const availW = Math.max(100, width - pad * 2);
  const availH = Math.max(100, height - pad * 2);
  const cellSize = Math.floor(Math.min(availW / cols, availH / rows));
  const boardW = cellSize * cols;
  const boardH = cellSize * rows;
  const ox = Math.floor((width - boardW) * 0.5);
  const oy = Math.floor((height - boardH) * 0.5);

  // Subtle outer arena frame glow
  octx.save();
  octx.fillStyle = '#0C1220';
  octx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  octx.lineWidth = 1.5;
  const framePad = Math.max(6, Math.round(cellSize * 0.18));
  roundRectPath(
    octx,
    ox - framePad,
    oy - framePad,
    boardW + framePad * 2,
    boardH + framePad * 2,
    Math.max(8, framePad + 4)
  );
  octx.fill();
  octx.stroke();
  octx.restore();

  // Floor subtle grid dots / checkerboard texture
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = ox + c * cellSize;
      const y = oy + r * cellSize;
      if ((r + c) % 2 === 0) {
        octx.fillStyle = 'rgba(148, 163, 184, 0.028)';
        octx.fillRect(x, y, cellSize, cellSize);
      }
      if (cellSize >= 18) {
        octx.fillStyle = 'rgba(148, 163, 184, 0.09)';
        octx.fillRect(x + cellSize * 0.5 - 0.75, y + cellSize * 0.5 - 0.75, 1.5, 1.5);
      }
    }
  }

  // Crisp architectural maze walls
  const wallWidth = Math.max(2, Math.min(4.2, cellSize * 0.11));
  octx.save();
  octx.beginPath();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = ox + c * cellSize;
      const y = oy + r * cellSize;
      const w = cells[r][c].walls;
      if (w.top) {
        octx.moveTo(x, y);
        octx.lineTo(x + cellSize, y);
      }
      if (w.left) {
        octx.moveTo(x, y);
        octx.lineTo(x, y + cellSize);
      }
      if (r === rows - 1 && w.bottom) {
        octx.moveTo(x, y + cellSize);
        octx.lineTo(x + cellSize, y + cellSize);
      }
      if (c === cols - 1 && w.right) {
        octx.moveTo(x + cellSize, y);
        octx.lineTo(x + cellSize, y + cellSize);
      }
    }
  }
  octx.lineCap = 'round';
  octx.lineJoin = 'round';
  octx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  octx.lineWidth = wallWidth + 2.4;
  octx.stroke();

  octx.strokeStyle = '#3B4F72';
  octx.lineWidth = wallWidth;
  octx.stroke();

  octx.strokeStyle = 'rgba(186, 230, 253, 0.3)';
  octx.lineWidth = Math.max(0.8, wallWidth * 0.3);
  octx.stroke();

  // Outer perimeter accent frame for clear bounds
  octx.strokeStyle = 'rgba(100, 116, 139, 0.6)';
  octx.lineWidth = wallWidth * 1.1;
  octx.strokeRect(ox, oy, boardW, boardH);
  octx.restore();

  staticCache = {
    canvas: offscreen,
    seed,
    rows,
    cols,
    width,
    height,
    ox,
    oy,
    cellSize,
    boardW,
    boardH,
  };
  return staticCache;
}

export function renderMazeCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: MazeRenderState
): void {
  const { maze, nowSec } = state;
  const { start, end } = maze;
  const layer = getOrBuildStaticLayer(width, height, maze);
  const { cellSize } = layer;
  const shakeOffsetX = Math.round(state.shakeX * cellSize);
  const shakeOffsetY = Math.round(state.shakeY * cellSize);
  const ox = layer.ox + shakeOffsetX;
  const oy = layer.oy + shakeOffsetY;

  ctx.save();

  // Draw cached static maze background, floor, frame, and walls in 1 blit
  if (shakeOffsetX !== 0 || shakeOffsetY !== 0) {
    ctx.fillStyle = '#070B14';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(layer.canvas, shakeOffsetX, shakeOffsetY);

  const isBattle = state.mode === 'battle' && state.battleRunners && state.battleRunners.length > 0;
  const isMultiplayer = state.mode === 'local2p' || state.mode === 'online';

  // 1. Visual "AI Brain" — soft translucent explored cells with frontier glow (single-race mode only)
  if (!isBattle && !isMultiplayer && !state.editMode) {
    const count = Math.min(state.exploredCount, state.exploredOrder.length);
    const inset = Math.max(2, cellSize * 0.11);
    const innerSize = Math.max(2, cellSize - inset * 2);
    const cornerR = Math.max(2, Math.min(5, cellSize * 0.14));

    for (let i = 0; i < count; i++) {
      const cell = state.exploredOrder[i];
      const age = Math.max(0, nowSec - state.exploredTimestamps[i]);
      const isFrontier =
        i >= count - Math.max(2, Math.ceil(maze.cols * 0.25)) &&
        state.aiStage === 'thinking';
      const settle = Math.min(1, age / 0.22);

      const x = ox + cell.c * cellSize + inset;
      const y = oy + cell.r * cellSize + inset;

      if (isFrontier) {
        ctx.fillStyle = `rgba(167, 139, 250, ${(0.46 - settle * 0.12).toFixed(3)})`;
        roundRectPath(ctx, x, y, innerSize, innerSize, cornerR);
        ctx.fill();
        ctx.strokeStyle = 'rgba(221, 214, 254, 0.6)';
        ctx.lineWidth = Math.max(1, cellSize * 0.04);
        ctx.stroke();
      } else {
        const fadeAlpha = state.aiStage === 'thinking' ? 0.24 : 0.17;
        const alpha = fadeAlpha + (1 - settle) * 0.18;
        ctx.fillStyle = `rgba(139, 92, 246, ${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, innerSize, innerSize);
      }
    }
  }

  if (isBattle) {
    // AI vs AI Battle mode: draw all 3 translucent exploration waves
    const runners = state.battleRunners!;
    const inset = Math.max(2, cellSize * 0.12);
    const innerSize = Math.max(2, cellSize - inset * 2);

    for (let rIdx = 0; rIdx < runners.length; rIdx++) {
      const runner = runners[rIdx];
      const palette = BATTLE_COLORS[runner.algorithm];
      const rCount = Math.min(runner.exploredCount, runner.exploredOrder.length);
      const frontierSpan = Math.max(2, Math.ceil(maze.cols * 0.2));

      for (let i = 0; i < rCount; i++) {
        const cell = runner.exploredOrder[i];
        const isFrontier = i >= rCount - frontierSpan && runner.stage === 'thinking';
        const x = ox + cell.c * cellSize + inset;
        const y = oy + cell.r * cellSize + inset;

        if (isFrontier) {
          ctx.fillStyle = palette.frontier;
          ctx.fillRect(x, y, innerSize, innerSize);
          ctx.strokeStyle = palette.frontierStroke;
          ctx.lineWidth = Math.max(1, cellSize * 0.035);
          ctx.strokeRect(x, y, innerSize, innerSize);
        } else {
          ctx.fillStyle = palette.fill;
          ctx.fillRect(x, y, innerSize, innerSize);
        }
      }
    }

    // Draw 3 slightly offset final path threads so overlapping corridors stay readable
    for (let rIdx = 0; rIdx < runners.length; rIdx++) {
      const runner = runners[rIdx];
      if (runner.path.length > 1 && runner.pathReveal > 0) {
        const palette = BATTLE_COLORS[runner.algorithm];
        const shift = palette.offset * cellSize;
        drawPathRibbon(
          ctx,
          runner.path,
          runner.pathReveal,
          ox + shift,
          oy + shift,
          cellSize,
          palette.pathGlow,
          palette.pathCore,
          true
        );
      }
    }

    // Start & Finish Beacons
    drawStartBeacon(ctx, ox + (start.c + 0.5) * cellSize, oy + (start.r + 0.5) * cellSize, cellSize, nowSec);
    drawFinishBeacon(ctx, ox + (end.c + 0.5) * cellSize, oy + (end.r + 0.5) * cellSize, cellSize, nowSec);

    // Draw 3 distinct runner shapes (BFS Cyan Circle, DFS Amber Triangle, A* Rose Diamond)
    for (let rIdx = 0; rIdx < runners.length; rIdx++) {
      const runner = runners[rIdx];
      const palette = BATTLE_COLORS[runner.algorithm];
      const shift = palette.offset * cellSize * 1.15;
      const rx = ox + (runner.x + 0.5) * cellSize + shift;
      const ry = oy + (runner.y + 0.5) * cellSize + shift;
      drawBattleRunner(ctx, rx, ry, cellSize * 0.86, runner.algorithm, palette.runner, palette.runnerStroke, nowSec);
    }
  } else if (isMultiplayer) {
    // Local 2-Player or Online Room Race
    const p2X = state.player2X ?? start.c;
    const p2Y = state.player2Y ?? start.r;
    const isLocal = state.mode === 'local2p';
    const p2TrailColor = isLocal
      ? 'rgba(245, 158, 11, 0.34)'
      : 'rgba(244, 63, 94, 0.34)';

    // Player 1 breadcrumb trail (Cyan)
    if (state.playerTrail.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < state.playerTrail.length; i++) {
        const node = state.playerTrail[i];
        const px = ox + (node.c + 0.5) * cellSize;
        const py = oy + (node.r + 0.5) * cellSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineTo(ox + (state.playerX + 0.5) * cellSize, oy + (state.playerY + 0.5) * cellSize);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.34)';
      ctx.lineWidth = Math.max(2, cellSize * 0.14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Player 2 breadcrumb trail (Amber in Local 2P, Rose in Online)
    if (state.showPlayer2 !== false && state.player2Trail && state.player2Trail.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < state.player2Trail.length; i++) {
        const node = state.player2Trail[i];
        const px = ox + (node.c + 0.5) * cellSize;
        const py = oy + (node.r + 0.5) * cellSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineTo(ox + (p2X + 0.5) * cellSize, oy + (p2Y + 0.5) * cellSize);
      ctx.strokeStyle = p2TrailColor;
      ctx.lineWidth = Math.max(2, cellSize * 0.14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    drawStartBeacon(ctx, ox + (start.c + 0.5) * cellSize, oy + (start.r + 0.5) * cellSize, cellSize, nowSec);
    drawFinishBeacon(ctx, ox + (end.c + 0.5) * cellSize, oy + (end.r + 0.5) * cellSize, cellSize, nowSec);

    const showP2 = state.showPlayer2 !== false;
    const distSq = showP2 ? (state.playerX - p2X) ** 2 + (state.playerY - p2Y) ** 2 : 99;
    const overlap = showP2 && distSq < 0.14 ? 0.135 * cellSize : 0;
    const markerCellSize = showP2 && distSq < 0.14 ? cellSize * 0.84 : cellSize;

    // Player 2 (Amber Triangle in Local 2P, Rose Diamond in Online)
    if (showP2) {
      if (isLocal) {
        drawBattleRunner(
          ctx,
          ox + (p2X + 0.5) * cellSize + overlap,
          oy + (p2Y + 0.5) * cellSize + overlap,
          markerCellSize,
          'dfs',
          '#F59E0B',
          '#FEF3C7',
          nowSec
        );
      } else {
        drawAiRunner(
          ctx,
          ox + (p2X + 0.5) * cellSize + overlap,
          oy + (p2Y + 0.5) * cellSize + overlap,
          markerCellSize,
          'racing',
          nowSec
        );
      }
    }

    // Player 1 (Glowing Electric Cyan orb)
    drawPlayerOrb(
      ctx,
      ox + (state.playerX + 0.5) * cellSize - overlap,
      oy + (state.playerY + 0.5) * cellSize - overlap,
      markerCellSize,
      state.playerScaleX,
      state.playerScaleY,
      state.bumpFlash,
      nowSec
    );
  } else {
    // Classic You vs AI mode
    // 2. Player breadcrumb trail
    if (state.playerTrail.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < state.playerTrail.length; i++) {
        const node = state.playerTrail[i];
        const px = ox + (node.c + 0.5) * cellSize;
        const py = oy + (node.r + 0.5) * cellSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineTo(ox + (state.playerX + 0.5) * cellSize, oy + (state.playerY + 0.5) * cellSize);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.3)';
      ctx.lineWidth = Math.max(2, cellSize * 0.14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 3. AI Discovered Path (drawn brightly after thinking finishes)
    if (state.aiPath.length > 1 && state.aiPathReveal > 0) {
      drawPathRibbon(
        ctx,
        state.aiPath,
        state.aiPathReveal,
        ox,
        oy,
        cellSize,
        'rgba(244, 63, 94, 0.34)',
        '#FB7185',
        false
      );
    }

    // 4. Start & Finish Beacons
    drawStartBeacon(ctx, ox + (start.c + 0.5) * cellSize, oy + (start.r + 0.5) * cellSize, cellSize, nowSec);
    drawFinishBeacon(ctx, ox + (end.c + 0.5) * cellSize, oy + (end.r + 0.5) * cellSize, cellSize, nowSec);

    // Separate slightly when sharing the same cell so both racers remain clearly visible inside walls
    const distSq = (state.playerX - state.aiX) ** 2 + (state.playerY - state.aiY) ** 2;
    const overlap = distSq < 0.14 ? 0.135 * cellSize : 0;
    const markerCellSize = distSq < 0.14 ? cellSize * 0.84 : cellSize;

    // 6. AI Opponent Character (Coral-Rose diamond core)
    drawAiRunner(
      ctx,
      ox + (state.aiX + 0.5) * cellSize + overlap,
      oy + (state.aiY + 0.5) * cellSize + overlap,
      markerCellSize,
      state.aiStage,
      nowSec
    );

    // 7. Player Character (Glowing Electric Cyan orb with squash & stretch)
    drawPlayerOrb(
      ctx,
      ox + (state.playerX + 0.5) * cellSize - overlap,
      oy + (state.playerY + 0.5) * cellSize - overlap,
      markerCellSize,
      state.playerScaleX,
      state.playerScaleY,
      state.bumpFlash,
      nowSec
    );
  }

  // 8. Pooled impact / trail particles
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    if (!p.active) continue;
    const t = p.life / p.maxLife;
    const alpha = Math.max(0, 1 - t);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(
      ox + (p.x + 0.5) * cellSize,
      oy + (p.y + 0.5) * cellSize,
      Math.max(1.2, p.size * cellSize * (1 - t * 0.45)),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 9. Fog of War radial 3-cell visibility spotlight (active during You vs AI race only; lifts on game over / edit mode)
  if (!isBattle && state.fogOfWar && state.phase === 'playing' && !state.editMode) {
    const px = ox + (state.playerX + 0.5) * cellSize;
    const py = oy + (state.playerY + 0.5) * cellSize;
    const innerR = cellSize * 2.15;
    const outerR = cellSize * 3.45;

    ctx.save();
    const fogGrad = ctx.createRadialGradient(px, py, innerR, px, py, outerR);
    fogGrad.addColorStop(0, 'rgba(5, 8, 17, 0)');
    fogGrad.addColorStop(0.62, 'rgba(5, 8, 17, 0.72)');
    fogGrad.addColorStop(1, 'rgba(5, 8, 17, 0.96)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(ox - 12, oy - 12, layer.boardW + 24, layer.boardH + 24);

    // Subtle crisp lantern ring cue at the 3-cell visibility edge
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, cellSize * 3.0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 10. Edit Walls interactive blueprint tint & hover highlight
  if (state.editMode) {
    ctx.save();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.52)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(ox - 2, oy - 2, layer.boardW + 4, layer.boardH + 4);
    ctx.setLineDash([]);

    if (state.hoveredWall) {
      drawWallHighlight(ctx, maze, state.hoveredWall, ox, oy, cellSize, 'hover');
    }
    if (state.rejectedWall && nowSec < state.rejectedWall.untilSec) {
      drawWallHighlight(ctx, maze, state.rejectedWall.edge, ox, oy, cellSize, 'reject');
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawPathRibbon(
  ctx: CanvasRenderingContext2D,
  path: Coord[],
  reveal: number,
  ox: number,
  oy: number,
  cellSize: number,
  glowColor: string,
  coreColor: string,
  compact: boolean
): void {
  const totalSegs = path.length - 1;
  const exactSeg = reveal * totalSegs;
  const fullSegs = Math.floor(exactSeg);
  const frac = exactSeg - fullSegs;

  ctx.save();
  ctx.beginPath();
  const p0 = path[0];
  ctx.moveTo(ox + (p0.c + 0.5) * cellSize, oy + (p0.r + 0.5) * cellSize);

  for (let i = 1; i <= fullSegs && i < path.length; i++) {
    const pt = path[i];
    ctx.lineTo(ox + (pt.c + 0.5) * cellSize, oy + (pt.r + 0.5) * cellSize);
  }

  if (fullSegs < totalSegs && frac > 0) {
    const a = path[fullSegs];
    const b = path[fullSegs + 1];
    ctx.lineTo(
      ox + (a.c + (b.c - a.c) * frac + 0.5) * cellSize,
      oy + (a.r + (b.r - a.r) * frac + 0.5) * cellSize
    );
  }

  ctx.strokeStyle = glowColor;
  ctx.lineWidth = compact ? Math.max(3, cellSize * 0.16) : Math.max(4, cellSize * 0.26);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.strokeStyle = coreColor;
  ctx.lineWidth = compact ? Math.max(1.5, cellSize * 0.075) : Math.max(1.8, cellSize * 0.1);
  ctx.stroke();
  ctx.restore();
}

function drawWallHighlight(
  ctx: CanvasRenderingContext2D,
  maze: MazeGrid,
  edge: WallEdge,
  ox: number,
  oy: number,
  cellSize: number,
  kind: 'hover' | 'reject'
): void {
  let x1 = 0;
  let y1 = 0;
  let x2 = 0;
  let y2 = 0;
  if (edge.side === 'right') {
    x1 = ox + (edge.c + 1) * cellSize;
    y1 = oy + edge.r * cellSize;
    x2 = x1;
    y2 = y1 + cellSize;
  } else {
    x1 = ox + edge.c * cellSize;
    y1 = oy + (edge.r + 1) * cellSize;
    x2 = x1 + cellSize;
    y2 = y1;
  }

  const currentlyClosed =
    edge.side === 'right'
      ? maze.cells[edge.r]?.[edge.c]?.walls.right
      : maze.cells[edge.r]?.[edge.c]?.walls.bottom;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineCap = 'round';

  if (kind === 'reject') {
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
    ctx.lineWidth = Math.max(6, cellSize * 0.22);
    ctx.stroke();
  } else {
    // Emerald when adding a wall, bright cyan dashed when removing an existing wall
    ctx.strokeStyle = currentlyClosed
      ? 'rgba(251, 113, 133, 0.48)'
      : 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = Math.max(6, cellSize * 0.2);
    ctx.stroke();

    ctx.strokeStyle = currentlyClosed ? '#FDA4AF' : '#6EE7B7';
    ctx.lineWidth = Math.max(2.5, cellSize * 0.09);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBattleRunner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cellSize: number,
  alg: AlgorithmId,
  fill: string,
  stroke: string,
  nowSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.2);
  const r = Math.max(4, cellSize * 0.25);
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1.2, cellSize * 0.055);

  if (alg === 'bfs') {
    // Circle
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.96 + pulse * 0.08), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (alg === 'dfs') {
    // Upward triangle
    const s = r * (1.12 + pulse * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.95, s * 0.78);
    ctx.lineTo(-s * 0.95, s * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Diamond (A*)
    ctx.rotate(Math.PI / 4);
    const s = r * (0.92 + pulse * 0.08);
    roundRectPath(ctx, -s, -s, s * 2, s * 2, Math.max(1, s * 0.22));
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawStartBeacon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cellSize: number,
  nowSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowSec * 3.1);
  const r = cellSize * 0.34;
  ctx.save();
  ctx.fillStyle = `rgba(52, 211, 153, ${0.14 + pulse * 0.08})`;
  ctx.beginPath();
  ctx.arc(x, y, r * (1.1 + pulse * 0.14), 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
  ctx.lineWidth = Math.max(1.2, cellSize * 0.05);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
  ctx.stroke();

  if (cellSize >= 22) {
    ctx.fillStyle = 'rgba(167, 243, 208, 0.88)';
    ctx.font = `700 ${Math.max(9, Math.round(cellSize * 0.28))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('S', x, y + 0.5);
  }
  ctx.restore();
}

function drawFinishBeacon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cellSize: number,
  nowSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowSec * 4.2);
  const r = cellSize * 0.36;
  ctx.save();

  const grad = ctx.createRadialGradient(x, y, r * 0.1, x, y, r * 1.45);
  grad.addColorStop(0, 'rgba(251, 191, 36, 0.52)');
  grad.addColorStop(0.55, 'rgba(251, 191, 36, 0.18)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Rotating gold diamond beacon
  ctx.translate(x, y);
  ctx.rotate(nowSec * 0.55);
  const s = r * (0.76 + pulse * 0.1);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.26)';
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = Math.max(1.5, cellSize * 0.06);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp inner core
  ctx.rotate(-nowSec * 0.55);
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, cellSize * 0.1), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAiRunner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cellSize: number,
  stage: AiStage,
  nowSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowSec * (stage === 'thinking' ? 7 : 5));
  const r = Math.max(4, cellSize * 0.27);
  ctx.save();

  // Soft outer glow
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.1);
  glow.addColorStop(0, stage === 'thinking' ? 'rgba(244, 63, 94, 0.5)' : 'rgba(244, 63, 94, 0.65)');
  glow.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  // AI diamond silhouette so it's distinct from Player orb (color-blind safe!)
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4 + (stage === 'thinking' ? pulse * 0.12 : 0));
  const size = r * (stage === 'thinking' ? 0.92 + pulse * 0.1 : 1.04);
  ctx.fillStyle = '#F43F5E';
  ctx.strokeStyle = '#FFE4E6';
  ctx.lineWidth = Math.max(1.2, cellSize * 0.05);
  roundRectPath(ctx, -size * 0.8, -size * 0.8, size * 1.6, size * 1.6, Math.max(1.5, size * 0.28));
  ctx.fill();
  ctx.stroke();

  // Center eye dot
  ctx.fillStyle = '#FFF1F2';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.4, size * 0.28), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayerOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cellSize: number,
  scaleX: number,
  scaleY: number,
  bumpFlash: number,
  nowSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowSec * 4.5);
  const r = Math.max(4.5, cellSize * 0.3);
  ctx.save();
  ctx.translate(x, y);

  // Outer glowing cyan halo
  const halo = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 2.35);
  halo.addColorStop(0, bumpFlash > 0.1 ? 'rgba(255, 255, 255, 0.72)' : 'rgba(34, 211, 238, 0.65)');
  halo.addColorStop(0.55, 'rgba(34, 211, 238, 0.2)');
  halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * (2.2 + pulse * 0.16), 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(scaleX, scaleY);

  // Main neon orb
  ctx.fillStyle = bumpFlash > 0.25 ? '#F0FDFA' : '#22D3EE';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bright rim & highlight
  ctx.strokeStyle = '#ECFEFF';
  ctx.lineWidth = Math.max(1.3, cellSize * 0.055);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(-r * 0.22, -r * 0.24, Math.max(1.2, r * 0.28), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
