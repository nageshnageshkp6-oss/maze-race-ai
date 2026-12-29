import { AlgorithmId } from './types';

export const PREDICTIONS_STORAGE_KEY = 'maze-race-predictions-v1';
export const STARTING_COINS = 500;
export const REFILL_AMOUNT = 200;
export const STAKE_PRESETS = [50, 100, 200] as const;

export interface PredictionState {
  coins: number;
  currentStreak: number;
  bestStreak: number;
  totalPredictions: number;
  correctPredictions: number;
  algoWins: Record<AlgorithmId, number>;
}

export interface PredictionSettlement {
  nextState: PredictionState;
  won: boolean;
  picked: AlgorithmId;
  winner: AlgorithmId;
  stake: number;
  multiplier: number;
  payout: number;
  netChange: number;
}

// Baseline multipliers matching arcade feel: A* favored (1.4x), BFS balanced (1.8x), DFS underdog (3.0x)
const BASE_MULTIPLIERS: Record<AlgorithmId, number> = {
  astar: 1.4,
  bfs: 1.8,
  dfs: 3.0,
};

// Baseline pseudo-shares used to nudge multipliers smoothly as real battles finish
const BASE_SHARES: Record<AlgorithmId, number> = {
  astar: 0.52,
  bfs: 0.31,
  dfs: 0.17,
};

const PRIOR_WEIGHT = 10;

export function createInitialPredictionState(): PredictionState {
  return {
    coins: STARTING_COINS,
    currentStreak: 0,
    bestStreak: 0,
    totalPredictions: 0,
    correctPredictions: 0,
    algoWins: {
      astar: 0,
      bfs: 0,
      dfs: 0,
    },
  };
}

export function loadPredictionState(): PredictionState {
  if (typeof window === 'undefined') return createInitialPredictionState();
  try {
    const raw = window.localStorage.getItem(PREDICTIONS_STORAGE_KEY);
    if (!raw) return createInitialPredictionState();
    const parsed = JSON.parse(raw) as Partial<PredictionState>;
    if (
      typeof parsed.coins === 'number' &&
      Number.isFinite(parsed.coins) &&
      typeof parsed.currentStreak === 'number' &&
      typeof parsed.bestStreak === 'number' &&
      parsed.algoWins &&
      typeof parsed.algoWins.bfs === 'number' &&
      typeof parsed.algoWins.dfs === 'number' &&
      typeof parsed.algoWins.astar === 'number'
    ) {
      return {
        coins: Math.max(0, Math.floor(parsed.coins)),
        currentStreak: Math.max(0, Math.floor(parsed.currentStreak)),
        bestStreak: Math.max(0, Math.floor(parsed.bestStreak)),
        totalPredictions: Math.max(0, Math.floor(parsed.totalPredictions ?? 0)),
        correctPredictions: Math.max(0, Math.floor(parsed.correctPredictions ?? 0)),
        algoWins: {
          bfs: Math.max(0, Math.floor(parsed.algoWins.bfs)),
          dfs: Math.max(0, Math.floor(parsed.algoWins.dfs)),
          astar: Math.max(0, Math.floor(parsed.algoWins.astar)),
        },
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return createInitialPredictionState();
}

export function savePredictionState(state: PredictionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREDICTIONS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Computes simple dynamic payout multipliers based on observed win frequency.
 * Starts at A* = 1.4x, BFS = 1.8x, DFS = 3.0x and shifts smoothly as algorithms win.
 */
export function getDynamicMultipliers(
  algoWins: Record<AlgorithmId, number>
): Record<AlgorithmId, number> {
  const totalObserved = algoWins.astar + algoWins.bfs + algoWins.dfs;
  const result = {} as Record<AlgorithmId, number>;

  for (const alg of ['astar', 'bfs', 'dfs'] as AlgorithmId[]) {
    const prior = BASE_SHARES[alg] * PRIOR_WEIGHT;
    const smoothShare = (prior + algoWins[alg]) / (PRIOR_WEIGHT + totalObserved);
    const ratio = BASE_SHARES[alg] / Math.max(0.05, smoothShare);
    const raw = BASE_MULTIPLIERS[alg] * ratio;
    const clamped = Math.max(1.2, Math.min(4.5, raw));
    result[alg] = Math.round(clamped * 10) / 10;
  }

  return result;
}

export function refillCoins(state: PredictionState): PredictionState {
  if (state.coins > 0) return state;
  return {
    ...state,
    coins: state.coins + REFILL_AMOUNT,
  };
}

export function clampStake(raw: number, balance: number): number {
  if (!Number.isFinite(raw)) return 0;
  const floored = Math.floor(raw);
  return Math.max(0, Math.min(floored, Math.max(0, balance)));
}

/**
 * Deducts stake when a battle starts with an active prediction.
 */
export function placePredictionStake(
  state: PredictionState,
  stake: number
): PredictionState {
  const valid = clampStake(stake, state.coins);
  return {
    ...state,
    coins: state.coins - valid,
  };
}

/**
 * Settles a prediction after the first algorithm finishes an AI vs AI Battle.
 * Note: stake is assumed to have already been deducted by placePredictionStake.
 */
export function settlePrediction(
  stateAfterStake: PredictionState,
  picked: AlgorithmId,
  winner: AlgorithmId,
  stake: number,
  multiplier: number
): PredictionSettlement {
  const won = picked === winner;
  const payout = won ? Math.round(stake * multiplier) : 0;
  const netChange = payout - stake;
  const nextStreak = won ? stateAfterStake.currentStreak + 1 : 0;

  const nextState: PredictionState = {
    coins: Math.max(0, stateAfterStake.coins + payout),
    currentStreak: nextStreak,
    bestStreak: Math.max(stateAfterStake.bestStreak, nextStreak),
    totalPredictions: stateAfterStake.totalPredictions + 1,
    correctPredictions: stateAfterStake.correctPredictions + (won ? 1 : 0),
    algoWins: {
      ...stateAfterStake.algoWins,
      [winner]: stateAfterStake.algoWins[winner] + 1,
    },
  };

  return {
    nextState,
    won,
    picked,
    winner,
    stake,
    multiplier,
    payout,
    netChange,
  };
}

/**
 * Records an AI Battle winner when no coin prediction was placed,
 * keeping dynamic multipliers responsive even on free-watch battles.
 */
export function recordBattleWinnerOnly(
  state: PredictionState,
  winner: AlgorithmId
): PredictionState {
  return {
    ...state,
    algoWins: {
      ...state.algoWins,
      [winner]: state.algoWins[winner] + 1,
    },
  };
}
