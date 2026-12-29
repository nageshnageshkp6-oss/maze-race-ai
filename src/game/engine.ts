import { ALGORITHMS, DIFFICULTIES, RaceSummary, RaceWinner, Scoreboard } from './types';

export const SCOREBOARD_STORAGE_KEY = 'maze-race-scoreboard-v1';

export function createInitialScoreboard(): Scoreboard {
  return {
    playerWins: 0,
    aiWins: 0,
    ties: 0,
    totalRaces: 0,
  };
}

export function loadScoreboard(): Scoreboard {
  if (typeof window === 'undefined') return createInitialScoreboard();
  try {
    const raw = window.localStorage.getItem(SCOREBOARD_STORAGE_KEY);
    if (!raw) return createInitialScoreboard();
    const parsed = JSON.parse(raw) as Partial<Scoreboard>;
    if (
      typeof parsed.playerWins === 'number' &&
      typeof parsed.aiWins === 'number' &&
      typeof parsed.ties === 'number' &&
      typeof parsed.totalRaces === 'number'
    ) {
      return {
        playerWins: Math.max(0, Math.floor(parsed.playerWins)),
        aiWins: Math.max(0, Math.floor(parsed.aiWins)),
        ties: Math.max(0, Math.floor(parsed.ties)),
        totalRaces: Math.max(0, Math.floor(parsed.totalRaces)),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return createInitialScoreboard();
}

export function saveScoreboard(board: Scoreboard): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SCOREBOARD_STORAGE_KEY, JSON.stringify(board));
  } catch {
    // Ignore storage write errors
  }
}

export function recordOutcome(
  board: Scoreboard,
  winner: Exclude<RaceWinner, null>
): Scoreboard {
  return {
    playerWins: board.playerWins + (winner === 'player' ? 1 : 0),
    aiWins: board.aiWins + (winner === 'ai' ? 1 : 0),
    ties: board.ties + (winner === 'tie' ? 1 : 0),
    totalRaces: board.totalRaces + 1,
  };
}

/**
 * Maps slider value (1..100) to AI visual exploration steps per second
 * and AI runner traversal tiles per second.
 */
export function speedSliderToRates(speedValue: number): {
  exploreStepsPerSec: number;
  runnerTilesPerSec: number;
  label: string;
} {
  const clamped = Math.max(1, Math.min(100, speedValue));
  const t = (clamped - 1) / 99;
  // Exponential curve so low settings let you study each cell comfortably
  const exploreStepsPerSec = Math.round(3 + Math.pow(t, 2.2) * 140);
  const runnerTilesPerSec = Number((1.6 + Math.pow(t, 1.45) * 9.5).toFixed(1));

  let label = 'Steady';
  if (clamped < 22) label = 'Slow';
  else if (clamped < 48) label = 'Watch';
  else if (clamped < 74) label = 'Brisk';
  else label = 'Turbo';

  return { exploreStepsPerSec, runnerTilesPerSec, label };
}

export function formatTime(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSeconds = safe / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((safe % 1000) / 100);
  if (minutes > 0) {
    return `${minutes}:${seconds.toString().padStart(2, '0')}.${tenths}`;
  }
  return `${seconds.toString().padStart(2, '0')}.${tenths}s`;
}

export function resolveWinner(
  playerFinished: boolean,
  aiFinished: boolean
): RaceWinner {
  if (playerFinished && aiFinished) return 'tie';
  if (playerFinished) return 'player';
  if (aiFinished) return 'ai';
  return null;
}

export function formatShareSummary(summary: RaceSummary): string {
  const diff = DIFFICULTIES[summary.difficulty];
  const alg = ALGORITHMS[summary.algorithm].label;
  const winnerLabel =
    summary.winner === 'player'
      ? 'You Won!'
      : summary.winner === 'tie'
        ? "It's a Tie!"
        : `AI (${alg}) Won`;
  const timeLabel = formatTime(summary.playerTimeMs ?? summary.elapsedMs);
  const fogTag = summary.fogOfWar ? ' · Fog of War' : '';
  const optimalMoves = Math.max(0, summary.optimalLength - 1);

  return [
    `Maze Race: You vs. AI`,
    `${diff.label} (${diff.sizeLabel}) · vs ${alg}${fogTag}`,
    `Winner: ${winnerLabel}`,
    `Moves: ${summary.playerMoves} (Optimal: ${optimalMoves}) · Time: ${timeLabel}`,
  ].join('\n');
}
