import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Flame,
  Home,
  RefreshCw,
  Shuffle,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ALGORITHMS,
  AlgorithmId,
  BattleEntry,
  Coord,
  coordsEqual,
  DIFFICULTIES,
  DifficultyId,
  Direction,
  DIRECTION_DELTAS,
  GameMode,
  GamePhase,
  MazeGrid,
  PathfindingResult,
  RaceSummary,
  Scoreboard,
  WallEdge,
} from './game/types';
import { canMove, generateMaze, stepInDirection } from './game/maze';
import { runBFS, solveMaze } from './game/pathfinding';
import {
  applyWallChange,
  findNearestInternalWall,
  getWallState,
  wallEdgeKey,
  wallEdgesEqual,
} from './game/wallEditor';
import {
  formatTime,
  loadScoreboard,
  recordOutcome,
  resolveWinner,
  saveScoreboard,
  speedSliderToRates,
} from './game/engine';
import {
  clampStake,
  getDynamicMultipliers,
  loadPredictionState,
  placePredictionStake,
  PredictionSettlement,
  PredictionState,
  recordBattleWinnerOnly,
  refillCoins,
  savePredictionState,
  settlePrediction,
} from './game/predictions';
import { OnlineRoomClient, OnlineEvent } from './game/onlineClient';
import { OnlineRoomSnapshot } from './game/roomLogic';
import { arcadeAudio } from './game/audio';
import {
  BattleRenderRunner,
  createParticlePool,
  getMazeBoardLayout,
  MazeRenderState,
  renderMazeCanvas,
  spawnParticles,
  updateParticles,
} from './game/renderer';
import { TitleOverlay } from './components/TitleOverlay';
import { ControlsPanel } from './components/ControlsPanel';
import { DPad } from './components/DPad';
import { OutcomeModal } from './components/OutcomeModal';
import {
  MultiplayerOutcomeModal,
  MultiplayerWinnerInfo,
} from './components/MultiplayerOutcomeModal';

const DEFAULT_MODE: GameMode = 'race';
const DEFAULT_DIFFICULTY: DifficultyId = 'medium';
const DEFAULT_ALGORITHM: AlgorithmId = 'astar';
const DEFAULT_SPEED = 42;
const HOLD_MOVE_INTERVAL_MS = 115;
const HOLD_INITIAL_DELAY_MS = 140;
const BATTLE_ALGORITHMS: AlgorithmId[] = ['bfs', 'dfs', 'astar'];

interface BattleRunnerSim extends BattleRenderRunner {
  accumExplore: number;
  accumMove: number;
  pathIndex: number;
  computeMs: number;
  finishOrder: number | null;
}

interface ActiveBetSnapshot {
  picked: AlgorithmId;
  stake: number;
  multiplier: number;
}

function keyToDirection(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'up';
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'down';
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'left';
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'right';
    default:
      return null;
  }
}

function wasdToDirection(key: string): Direction | null {
  switch (key) {
    case 'w':
    case 'W':
      return 'up';
    case 's':
    case 'S':
      return 'down';
    case 'a':
    case 'A':
      return 'left';
    case 'd':
    case 'D':
      return 'right';
    default:
      return null;
  }
}

function arrowsToDirection(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}

function buildBattleSims(maze: MazeGrid, nowSec: number): BattleRunnerSim[] {
  return BATTLE_ALGORITHMS.map((alg) => {
    const res = solveMaze(maze, alg);
    const ts = new Float32Array(res.exploredOrder.length + 16);
    ts[0] = nowSec;
    return {
      algorithm: alg,
      exploredOrder: res.exploredOrder,
      exploredCount: 1,
      exploredTimestamps: ts,
      stage: 'thinking',
      path: res.path,
      pathReveal: 0,
      x: maze.start.c,
      y: maze.start.r,
      accumExplore: 0,
      accumMove: 0,
      pathIndex: 0,
      computeMs: res.computeMs,
      finishOrder: null,
    };
  });
}

function snapshotBattleEntries(sims: BattleRunnerSim[]): BattleEntry[] {
  return sims.map((b) => ({
    algorithm: b.algorithm,
    stage: b.stage,
    exploredCount: b.exploredCount,
    totalExplored: b.exploredOrder.length,
    pathLength: b.path.length,
    computeMs: b.computeMs,
    runnerMoves: b.pathIndex,
    finishOrder: b.finishOrder,
  }));
}

async function writeTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function App() {
  const [mode, setMode] = useState<GameMode>(DEFAULT_MODE);
  const [phase, setPhase] = useState<GamePhase>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'playing';
    }
    return 'title';
  });
  const [difficulty, setDifficulty] = useState<DifficultyId>(DEFAULT_DIFFICULTY);
  const [algorithm, setAlgorithm] = useState<AlgorithmId>(DEFAULT_ALGORITHM);
  const [speedValue, setSpeedValue] = useState<number>(DEFAULT_SPEED);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [editMode, setEditMode] = useState<boolean>(false);
  const [editHint, setEditHint] = useState<string | null>(null);
  const [fogOfWar, setFogOfWar] = useState<boolean>(false);
  const [howItWorksOpen, setHowItWorksOpen] = useState<boolean>(false);
  const [scoreboard, setScoreboard] = useState<Scoreboard>(() => loadScoreboard());

  // Virtual Coin Prediction state (for AI vs AI Battle mode)
  const [prediction, setPrediction] = useState<PredictionState>(() =>
    loadPredictionState()
  );
  const [battlePhase, setBattlePhase] = useState<'predict' | 'running' | 'done'>(
    'predict'
  );
  const [selectedPick, setSelectedPick] = useState<AlgorithmId>('astar');
  const [stake, setStake] = useState<number>(() => {
    const initial = loadPredictionState();
    return Math.min(50, initial.coins);
  });
  const [predictionBanner, setPredictionBanner] =
    useState<PredictionSettlement | null>(null);
  const [freeBattleWinner, setFreeBattleWinner] = useState<AlgorithmId | null>(
    null
  );

  // Online Room state
  const [onlineConnected, setOnlineConnected] = useState<boolean>(false);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [onlineSlot, setOnlineSlot] = useState<1 | 2 | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  const [playerMoves, setPlayerMoves] = useState<number>(0);
  const [player2Moves, setPlayer2Moves] = useState<number>(0);
  const [aiMoves, setAiMoves] = useState<number>(0);
  const [aiExploredUi, setAiExploredUi] = useState<number>(0);
  const [aiStatusText, setAiStatusText] = useState<string>('Thinking');
  const [battleEntries, setBattleEntries] = useState<BattleEntry[]>([]);
  const [summary, setSummary] = useState<RaceSummary | null>(null);
  const [mpOutcome, setMpOutcome] = useState<MultiplayerWinnerInfo | null>(null);
  const [modalDismissed, setModalDismissed] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const multipliers = useMemo(
    () => getDynamicMultipliers(prediction.algoWins),
    [prediction.algoWins]
  );

  // Refs for 60Hz decoupled simulation
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<HTMLSpanElement | null>(null);
  const lastTimerTextRef = useRef<string>('00.0s');
  const mazeRef = useRef<MazeGrid | null>(null);
  const optimalLengthRef = useRef<number>(1);
  const solutionRef = useRef<PathfindingResult | null>(null);
  const battleSimsRef = useRef<BattleRunnerSim[]>([]);
  const battleFinishCountRef = useRef<number>(0);
  const battleDoneFlushedRef = useRef<boolean>(false);
  const battleSettledRef = useRef<boolean>(false);
  const activeBetRef = useRef<ActiveBetSnapshot | null>(null);

  const onlineClientRef = useRef<OnlineRoomClient | null>(null);
  const onlineRoomRef = useRef<OnlineRoomSnapshot | null>(null);
  const onlineSlotRef = useRef<1 | 2 | null>(null);
  const onlineFinishedKeyRef = useRef<string | null>(null);

  const modeRef = useRef<GameMode>(mode);
  const phaseRef = useRef<GamePhase>(phase);
  const battlePhaseRef = useRef<'predict' | 'running' | 'done'>(battlePhase);
  const algorithmRef = useRef<AlgorithmId>(algorithm);
  const difficultyRef = useRef<DifficultyId>(difficulty);
  const speedRef = useRef<number>(speedValue);
  const editModeRef = useRef<boolean>(editMode);
  const fogOfWarRef = useRef<boolean>(fogOfWar);
  const scoreboardRef = useRef<Scoreboard>(scoreboard);
  const predictionRef = useRef<PredictionState>(prediction);

  // Wall editing pointer refs
  const hoveredWallRef = useRef<WallEdge | null>(null);
  const rejectedWallRef = useRef<{ edge: WallEdge; untilSec: number } | null>(null);
  const dragEditRef = useRef<{
    active: boolean;
    targetClosed: boolean;
    lastEdgeKey: string | null;
  }>({ active: false, targetClosed: true, lastEdgeKey: null });

  const toastTimerRef = useRef<number | null>(null);
  const editHintTimerRef = useRef<number | null>(null);

  const simRef = useRef<{
    playerPos: Coord;
    playerX: number;
    playerY: number;
    playerScaleX: number;
    playerScaleY: number;
    playerTrail: Coord[];
    playerMoves: number;
    playerFinished: boolean;
    playerTimeMs: number | null;
    player2Pos: Coord;
    player2X: number;
    player2Y: number;
    player2ScaleX: number;
    player2ScaleY: number;
    player2Trail: Coord[];
    player2Moves: number;
    player2Finished: boolean;
    player2TimeMs: number | null;
    exploredCount: number;
    exploredAccum: number;
    exploredTimestamps: Float32Array;
    aiStage: 'thinking' | 'racing' | 'finished';
    aiPathReveal: number;
    aiPathIndex: number;
    aiMoveAccum: number;
    aiX: number;
    aiY: number;
    aiMoves: number;
    aiFinished: boolean;
    aiTimeMs: number | null;
    elapsedMs: number;
    winner: 'player' | 'ai' | 'tie' | null;
    shakeTimer: number;
    shakeStrength: number;
    bumpFlash: number;
    lastHudSyncMs: number;
    demoResetTimer: number;
    particles: ReturnType<typeof createParticlePool>;
  }>({
    playerPos: { r: 0, c: 0 },
    playerX: 0,
    playerY: 0,
    playerScaleX: 1,
    playerScaleY: 1,
    playerTrail: [{ r: 0, c: 0 }],
    playerMoves: 0,
    playerFinished: false,
    playerTimeMs: null,
    player2Pos: { r: 0, c: 0 },
    player2X: 0,
    player2Y: 0,
    player2ScaleX: 1,
    player2ScaleY: 1,
    player2Trail: [{ r: 0, c: 0 }],
    player2Moves: 0,
    player2Finished: false,
    player2TimeMs: null,
    exploredCount: 0,
    exploredAccum: 0,
    exploredTimestamps: new Float32Array(1024),
    aiStage: 'thinking',
    aiPathReveal: 0,
    aiPathIndex: 0,
    aiMoveAccum: 0,
    aiX: 0,
    aiY: 0,
    aiMoves: 0,
    aiFinished: false,
    aiTimeMs: null,
    elapsedMs: 0,
    winner: null,
    shakeTimer: 0,
    shakeStrength: 0,
    bumpFlash: 0,
    lastHudSyncMs: 0,
    demoResetTimer: 0,
    particles: createParticlePool(),
  });

  const heldDirRef = useRef<{
    dir: Direction | null;
    pressedAt: number;
    lastStepAt: number;
  }>({ dir: null, pressedAt: 0, lastStepAt: 0 });

  const heldDir2Ref = useRef<{
    dir: Direction | null;
    pressedAt: number;
    lastStepAt: number;
  }>({ dir: null, pressedAt: 0, lastStepAt: 0 });

  // Sync refs with latest React state
  useEffect(() => {
    modeRef.current = mode;
    document.body.dataset.mode = mode;
  }, [mode]);

  useEffect(() => {
    phaseRef.current = phase;
    document.body.dataset.state = phase;
  }, [phase]);

  useEffect(() => {
    battlePhaseRef.current = battlePhase;
  }, [battlePhase]);

  useEffect(() => {
    algorithmRef.current = algorithm;
  }, [algorithm]);

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  useEffect(() => {
    speedRef.current = speedValue;
  }, [speedValue]);

  useEffect(() => {
    editModeRef.current = editMode;
    document.body.dataset.editing = editMode ? 'true' : 'false';
  }, [editMode]);

  useEffect(() => {
    fogOfWarRef.current = fogOfWar;
  }, [fogOfWar]);

  useEffect(() => {
    scoreboardRef.current = scoreboard;
  }, [scoreboard]);

  useEffect(() => {
    predictionRef.current = prediction;
  }, [prediction]);

  useEffect(() => {
    onlineRoomRef.current = onlineRoom;
  }, [onlineRoom]);

  useEffect(() => {
    onlineSlotRef.current = onlineSlot;
  }, [onlineSlot]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (editHintTimerRef.current) window.clearTimeout(editHintTimerRef.current);
      if (onlineClientRef.current) {
        onlineClientRef.current.disconnect();
        onlineClientRef.current = null;
      }
    };
  }, []);

  const flashToast = useCallback((message: string) => {
    setToastText(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      setCopied(false);
    }, 2200);
  }, []);

  const flashEditHint = useCallback((message: string) => {
    setEditHint(message);
    if (editHintTimerRef.current) window.clearTimeout(editHintTimerRef.current);
    editHintTimerRef.current = window.setTimeout(() => {
      setEditHint(null);
    }, 2200);
  }, []);

  const resetOnMaze = useCallback(
    (
      maze: MazeGrid,
      nextMode: GameMode,
      alg: AlgorithmId,
      targetPhase: GamePhase,
      keepEditing = false
    ) => {
      const nowSec = performance.now() * 0.001;
      const solution = solveMaze(maze, alg);
      const optimal = alg === 'bfs' ? solution : runBFS(maze);
      mazeRef.current = maze;
      solutionRef.current = solution;
      optimalLengthRef.current = optimal.path.length;

      // Always precompute battle sims when entering battle mode
      if (nextMode === 'battle') {
        const sims = buildBattleSims(maze, nowSec);
        battleSimsRef.current = sims;
        battleFinishCountRef.current = 0;
        battleDoneFlushedRef.current = false;
        battleSettledRef.current = false;
        activeBetRef.current = null;
        setBattleEntries(snapshotBattleEntries(sims));
        setBattlePhase('predict');
        battlePhaseRef.current = 'predict';
        setPredictionBanner(null);
        setFreeBattleWinner(null);
      } else {
        battleSimsRef.current = [];
        battleFinishCountRef.current = 0;
        battleDoneFlushedRef.current = false;
        battleSettledRef.current = false;
        activeBetRef.current = null;
        setPredictionBanner(null);
        setFreeBattleWinner(null);
      }

      const s = simRef.current;
      s.playerPos = { ...maze.start };
      s.playerX = maze.start.c;
      s.playerY = maze.start.r;
      s.playerScaleX = 1;
      s.playerScaleY = 1;
      s.playerTrail = [{ ...maze.start }];
      s.playerMoves = 0;
      s.playerFinished = false;
      s.playerTimeMs = null;

      s.player2Pos = { ...maze.start };
      s.player2X = maze.start.c;
      s.player2Y = maze.start.r;
      s.player2ScaleX = 1;
      s.player2ScaleY = 1;
      s.player2Trail = [{ ...maze.start }];
      s.player2Moves = 0;
      s.player2Finished = false;
      s.player2TimeMs = null;

      s.exploredCount = 1;
      s.exploredAccum = 0;
      if (s.exploredTimestamps.length < solution.exploredOrder.length + 16) {
        s.exploredTimestamps = new Float32Array(solution.exploredOrder.length + 64);
      } else {
        s.exploredTimestamps.fill(0);
      }
      s.exploredTimestamps[0] = nowSec;

      s.aiStage = 'thinking';
      s.aiPathReveal = 0;
      s.aiPathIndex = 0;
      s.aiMoveAccum = 0;
      s.aiX = maze.start.c;
      s.aiY = maze.start.r;
      s.aiMoves = 0;
      s.aiFinished = false;
      s.aiTimeMs = null;

      s.elapsedMs = 0;
      s.winner = null;
      s.shakeTimer = 0;
      s.shakeStrength = 0;
      s.bumpFlash = 0;
      s.demoResetTimer = 0;
      s.particles.forEach((p) => (p.active = false));

      heldDirRef.current = { dir: null, pressedAt: 0, lastStepAt: 0 };
      heldDir2Ref.current = { dir: null, pressedAt: 0, lastStepAt: 0 };
      hoveredWallRef.current = null;
      rejectedWallRef.current = null;
      dragEditRef.current = { active: false, targetClosed: true, lastEdgeKey: null };

      setEditMode(keepEditing);
      editModeRef.current = keepEditing;
      setEditHint(null);
      setPlayerMoves(0);
      setPlayer2Moves(0);
      setAiMoves(0);
      setAiExploredUi(1);
      setAiStatusText(keepEditing ? 'Editing' : 'Thinking');
      setSummary(null);
      setMpOutcome(null);
      setModalDismissed(false);
      setCopied(false);
      setPhase(targetPhase);
      phaseRef.current = targetPhase;

      if (timerRef.current) {
        timerRef.current.textContent = formatTime(0);
        lastTimerTextRef.current = '00.0s';
      }
    },
    []
  );

  // Sync an authoritative Online Room snapshot into maze + render simulation state
  const applyOnlineSnapshot = useCallback(
    (
      room: OnlineRoomSnapshot,
      mySlot: 1 | 2 | null,
      event?: string
    ) => {
      onlineRoomRef.current = room;
      setOnlineRoom(room);
      if (mySlot) {
        onlineSlotRef.current = mySlot;
        setOnlineSlot(mySlot);
      }
      setDifficulty(room.difficulty);
      difficultyRef.current = room.difficulty;

      const curMaze = mazeRef.current;
      const mazeChanged =
        !curMaze ||
        curMaze.seed !== room.seed ||
        curMaze.difficulty !== room.difficulty ||
        event === 'room:rematch' ||
        event === 'room:new-maze' ||
        event === 'player:joined' ||
        event === 'room:joined';

      const s = simRef.current;

      if (mazeChanged) {
        const syncedMaze = generateMaze(room.difficulty, room.seed);
        mazeRef.current = syncedMaze;
        solutionRef.current = solveMaze(syncedMaze, algorithmRef.current);
        optimalLengthRef.current = runBFS(syncedMaze).path.length;
        s.playerPos = { ...syncedMaze.start };
        s.playerX = syncedMaze.start.c;
        s.playerY = syncedMaze.start.r;
        s.playerTrail = [{ ...syncedMaze.start }];
        s.playerMoves = 0;
        s.playerFinished = false;
        s.player2Pos = { ...syncedMaze.start };
        s.player2X = syncedMaze.start.c;
        s.player2Y = syncedMaze.start.r;
        s.player2Trail = [{ ...syncedMaze.start }];
        s.player2Moves = 0;
        s.player2Finished = false;
        s.winner = null;
        s.particles.forEach((p) => (p.active = false));
        onlineFinishedKeyRef.current = null;
        setMpOutcome(null);
        setModalDismissed(false);
        setCopied(false);
        if (room.status === 'racing') {
          setPhase('playing');
          phaseRef.current = 'playing';
          arcadeAudio.playStart();
        } else if (room.status === 'waiting') {
          setPhase('playing');
          phaseRef.current = 'playing';
        }
      }

      const activeSlot: 1 | 2 = mySlot ?? onlineSlotRef.current ?? 1;
      const oppSlot: 1 | 2 = activeSlot === 1 ? 2 : 1;
      const me = room.players[activeSlot];
      const opp = room.players[oppSlot];

      if (me) {
        const prevPos = s.playerPos;
        s.playerPos = { ...me.pos };
        s.playerMoves = me.moves;
        setPlayerMoves(me.moves);
        if (!coordsEqual(prevPos, me.pos)) {
          const prevTrail = s.playerTrail[s.playerTrail.length - 2];
          if (prevTrail && coordsEqual(prevTrail, me.pos)) s.playerTrail.pop();
          else {
            s.playerTrail.push({ ...me.pos });
            if (s.playerTrail.length > 400) s.playerTrail.shift();
          }
        }
      }

      if (opp) {
        const prevOpp = s.player2Pos;
        s.player2Pos = { ...opp.pos };
        s.player2Moves = opp.moves;
        setPlayer2Moves(opp.moves);
        if (!coordsEqual(prevOpp, opp.pos)) {
          const prevTrail2 = s.player2Trail[s.player2Trail.length - 2];
          if (prevTrail2 && coordsEqual(prevTrail2, opp.pos)) s.player2Trail.pop();
          else {
            s.player2Trail.push({ ...opp.pos });
            if (s.player2Trail.length > 400) s.player2Trail.shift();
          }
        }
      } else {
        setPlayer2Moves(0);
      }

      s.elapsedMs = room.elapsedMs;
      if (timerRef.current) {
        const formatted = formatTime(room.elapsedMs);
        lastTimerTextRef.current = formatted;
        timerRef.current.textContent = formatted;
      }

      if (room.status === 'racing' && phaseRef.current !== 'playing') {
        setPhase('playing');
        phaseRef.current = 'playing';
      }

      if (room.status === 'finished' && room.winnerSlot !== null) {
        const finishKey = `${room.code}:${room.seed}:${room.winnerSlot}:${room.elapsedMs}`;
        if (onlineFinishedKeyRef.current !== finishKey) {
          onlineFinishedKeyRef.current = finishKey;
          const iWon = room.winnerSlot === activeSlot;
          const maze = mazeRef.current;
          if (maze) {
            spawnParticles(
              s.particles,
              maze.end.c,
              maze.end.r,
              26,
              iWon ? '#22D3EE' : '#F43F5E',
              3.8
            );
          }
          if (iWon) {
            arcadeAudio.playPlayerWin();
            const nextBoard = recordOutcome(scoreboardRef.current, 'player');
            scoreboardRef.current = nextBoard;
            setScoreboard(nextBoard);
            saveScoreboard(nextBoard);
          } else {
            arcadeAudio.playAiWin();
            const nextBoard = recordOutcome(scoreboardRef.current, 'ai');
            scoreboardRef.current = nextBoard;
            setScoreboard(nextBoard);
            saveScoreboard(nextBoard);
          }

          const myMoves = me?.moves ?? s.playerMoves;
          const oppMoves = opp?.moves ?? s.player2Moves;
          const diffLabel = `${DIFFICULTIES[room.difficulty].label} ${DIFFICULTIES[room.difficulty].sizeLabel}`;
          setMpOutcome({
            title: iWon ? 'You Won!' : 'Opponent Won!',
            subtitle: iWon
              ? `Room ${room.code} — you reached the exit first.`
              : `Room ${room.code} — your opponent reached the exit first.`,
            accent: iWon ? 'cyan' : 'rose',
            leftLabel: 'You',
            leftMoves: myMoves,
            rightLabel: 'Opponent',
            rightMoves: oppMoves,
            elapsedMs: room.elapsedMs,
            shareText: `Maze Race Online (${room.code} · ${diffLabel}): ${
              iWon ? 'I won' : 'Opponent won'
            } in ${formatTime(room.elapsedMs)} (${myMoves} vs ${oppMoves} moves)!`,
          });
          setModalDismissed(false);
          setPhase('gameover');
          phaseRef.current = 'gameover';
        }
      }
    },
    []
  );

  const ensureOnlineClient = useCallback(() => {
    if (onlineClientRef.current) return onlineClientRef.current;
    const client = new OnlineRoomClient((ev: OnlineEvent) => {
      if (ev.type === 'connected') {
        setOnlineConnected(true);
        setOnlineError(null);
      } else if (ev.type === 'disconnected') {
        setOnlineConnected(false);
      } else if (ev.type === 'room:error') {
        setOnlineError(ev.error);
        arcadeAudio.playBump();
      } else if (ev.type === 'room:left') {
        setOnlineRoom(null);
        onlineRoomRef.current = null;
        setOnlineSlot(null);
        onlineSlotRef.current = null;
        setOnlineError(null);
      } else if (ev.type === 'room:joined') {
        setOnlineError(null);
        applyOnlineSnapshot(ev.room, ev.slot, 'room:joined');
      } else if (ev.type === 'room:state') {
        setOnlineError(null);
        applyOnlineSnapshot(ev.room, onlineSlotRef.current, ev.event);
      }
    });
    onlineClientRef.current = client;
    client.connect();
    return client;
  }, [applyOnlineSnapshot]);

  const disconnectOnlineClient = useCallback(() => {
    if (onlineClientRef.current) {
      onlineClientRef.current.disconnect();
      onlineClientRef.current = null;
    }
    setOnlineConnected(false);
    setOnlineRoom(null);
    onlineRoomRef.current = null;
    setOnlineSlot(null);
    onlineSlotRef.current = null;
    setOnlineError(null);
    onlineFinishedKeyRef.current = null;
  }, []);

  // Initialize first maze on mount
  useEffect(() => {
    const initialMaze = generateMaze(DEFAULT_DIFFICULTY);
    resetOnMaze(initialMaze, DEFAULT_MODE, DEFAULT_ALGORITHM, phaseRef.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finalizeRace = useCallback((winner: 'player' | 'ai' | 'tie') => {
    const s = simRef.current;
    const maze = mazeRef.current;
    const sol = solutionRef.current;
    if (!maze || !sol || s.winner !== null) return;

    s.winner = winner;
    const nextBoard = recordOutcome(scoreboardRef.current, winner);
    scoreboardRef.current = nextBoard;
    setScoreboard(nextBoard);
    saveScoreboard(nextBoard);

    const endPos = maze.end;
    spawnParticles(
      s.particles,
      endPos.c,
      endPos.r,
      26,
      winner === 'player' ? '#22D3EE' : winner === 'ai' ? '#F43F5E' : '#FBBF24',
      3.8
    );

    if (winner === 'player') arcadeAudio.playPlayerWin();
    else arcadeAudio.playAiWin();

    setPlayerMoves(s.playerMoves);
    setAiMoves(s.aiMoves);
    setAiExploredUi(s.exploredCount);
    setAiStatusText(winner === 'ai' ? 'Finished' : winner === 'tie' ? 'Tied' : 'Defeated');

    setSummary({
      winner,
      algorithm: algorithmRef.current,
      difficulty: difficultyRef.current,
      playerMoves: s.playerMoves,
      playerTimeMs: s.playerTimeMs,
      aiMoves: s.aiMoves,
      aiPathLength: sol.path.length,
      aiExploredCount: s.exploredCount,
      aiTimeMs: s.aiTimeMs,
      optimalLength: optimalLengthRef.current,
      elapsedMs: s.elapsedMs,
      fogOfWar: fogOfWarRef.current,
    });
    setModalDismissed(false);
    setCopied(false);
    setPhase('gameover');
    phaseRef.current = 'gameover';
  }, []);

  const finalizeLocal2p = useCallback((winnerPlayer: 1 | 2) => {
    const s = simRef.current;
    const maze = mazeRef.current;
    if (!maze || s.winner !== null) return;

    s.winner = winnerPlayer === 1 ? 'player' : 'ai';
    const nextBoard = recordOutcome(
      scoreboardRef.current,
      winnerPlayer === 1 ? 'player' : 'ai'
    );
    scoreboardRef.current = nextBoard;
    setScoreboard(nextBoard);
    saveScoreboard(nextBoard);

    spawnParticles(
      s.particles,
      maze.end.c,
      maze.end.r,
      28,
      winnerPlayer === 1 ? '#22D3EE' : '#F59E0B',
      4.0
    );
    arcadeAudio.playPlayerWin();

    const diffLabel = `${DIFFICULTIES[difficultyRef.current].label} ${DIFFICULTIES[difficultyRef.current].sizeLabel}`;
    setMpOutcome({
      title: winnerPlayer === 1 ? 'Player 1 Wins!' : 'Player 2 Wins!',
      subtitle:
        winnerPlayer === 1
          ? 'WASD took the crown on this maze.'
          : 'Arrow Keys took the crown on this maze.',
      accent: winnerPlayer === 1 ? 'cyan' : 'amber',
      leftLabel: 'P1 (WASD)',
      leftMoves: s.playerMoves,
      rightLabel: 'P2 (Arrows)',
      rightMoves: s.player2Moves,
      elapsedMs: s.elapsedMs,
      shareText: `Maze Race 2P (${diffLabel}): Player ${winnerPlayer} won in ${formatTime(
        s.elapsedMs
      )} (${s.playerMoves} vs ${s.player2Moves} moves)!`,
    });
    setModalDismissed(false);
    setCopied(false);
    setPhase('gameover');
    phaseRef.current = 'gameover';
  }, []);

  const attemptPlayerMove = useCallback(
    (dir: Direction) => {
      if (phaseRef.current !== 'playing' || editModeRef.current) return;
      const curMode = modeRef.current;
      if (curMode !== 'race' && curMode !== 'local2p' && curMode !== 'online') return;

      const maze = mazeRef.current;
      const s = simRef.current;
      if (!maze || s.playerFinished || s.winner !== null) return;

      if (curMode === 'online') {
        const room = onlineRoomRef.current;
        if (!room || room.status !== 'racing') return;
      }

      const { dr, dc } = DIRECTION_DELTAS[dir];

      if (!canMove(maze, s.playerPos, dir)) {
        s.bumpFlash = 1;
        s.shakeTimer = 0.14;
        s.shakeStrength = 0.11;
        spawnParticles(
          s.particles,
          s.playerPos.c + dc * 0.35,
          s.playerPos.r + dr * 0.35,
          5,
          '#64748B',
          1.8,
          Math.PI * 0.7,
          Math.atan2(dr, dc)
        );
        arcadeAudio.playBump();
        return;
      }

      const next = stepInDirection(s.playerPos, dir);
      s.playerPos = next;
      s.playerMoves += 1;
      setPlayerMoves(s.playerMoves);

      if (dc !== 0) {
        s.playerScaleX = 1.24;
        s.playerScaleY = 0.82;
      } else {
        s.playerScaleX = 0.82;
        s.playerScaleY = 1.24;
      }

      const prev = s.playerTrail[s.playerTrail.length - 2];
      if (prev && coordsEqual(prev, next)) {
        s.playerTrail.pop();
      } else {
        s.playerTrail.push({ ...next });
        if (s.playerTrail.length > 400) {
          s.playerTrail.shift();
        }
      }

      spawnParticles(
        s.particles,
        next.c - dc * 0.25,
        next.r - dr * 0.25,
        4,
        '#22D3EE',
        1.4,
        Math.PI * 0.55,
        Math.atan2(-dr, -dc)
      );
      arcadeAudio.playMove();

      if (curMode === 'online') {
        onlineClientRef.current?.sendMove(dir);
        return;
      }

      if (coordsEqual(next, maze.end)) {
        s.playerFinished = true;
        s.playerTimeMs = s.elapsedMs;
        if (curMode === 'local2p') {
          finalizeLocal2p(1);
        } else {
          const winner = resolveWinner(s.playerFinished, s.aiFinished);
          if (winner) {
            finalizeRace(winner);
          }
        }
      }
    },
    [finalizeLocal2p, finalizeRace]
  );

  const attemptPlayer2Move = useCallback(
    (dir: Direction) => {
      if (
        phaseRef.current !== 'playing' ||
        modeRef.current !== 'local2p' ||
        editModeRef.current
      ) {
        return;
      }
      const maze = mazeRef.current;
      const s = simRef.current;
      if (!maze || s.player2Finished || s.winner !== null) return;

      const { dr, dc } = DIRECTION_DELTAS[dir];

      if (!canMove(maze, s.player2Pos, dir)) {
        s.shakeTimer = 0.12;
        s.shakeStrength = 0.09;
        spawnParticles(
          s.particles,
          s.player2Pos.c + dc * 0.35,
          s.player2Pos.r + dr * 0.35,
          5,
          '#92400E',
          1.6,
          Math.PI * 0.7,
          Math.atan2(dr, dc)
        );
        arcadeAudio.playBump();
        return;
      }

      const next = stepInDirection(s.player2Pos, dir);
      s.player2Pos = next;
      s.player2Moves += 1;
      setPlayer2Moves(s.player2Moves);

      if (dc !== 0) {
        s.player2ScaleX = 1.24;
        s.player2ScaleY = 0.82;
      } else {
        s.player2ScaleX = 0.82;
        s.player2ScaleY = 1.24;
      }

      const prev = s.player2Trail[s.player2Trail.length - 2];
      if (prev && coordsEqual(prev, next)) {
        s.player2Trail.pop();
      } else {
        s.player2Trail.push({ ...next });
        if (s.player2Trail.length > 400) {
          s.player2Trail.shift();
        }
      }

      spawnParticles(
        s.particles,
        next.c - dc * 0.25,
        next.r - dr * 0.25,
        4,
        '#F59E0B',
        1.4,
        Math.PI * 0.55,
        Math.atan2(-dr, -dc)
      );
      arcadeAudio.playMove();

      if (coordsEqual(next, maze.end)) {
        s.player2Finished = true;
        s.player2TimeMs = s.elapsedMs;
        finalizeLocal2p(2);
      }
    },
    [finalizeLocal2p]
  );

  // Settle a virtual coin prediction on 1st place finish in AI vs AI Battle
  const settleBattleWinner = useCallback((winnerAlg: AlgorithmId) => {
    if (battleSettledRef.current) return;
    battleSettledRef.current = true;
    const bet = activeBetRef.current;

    if (bet && bet.stake > 0) {
      const settlement = settlePrediction(
        predictionRef.current,
        bet.picked,
        winnerAlg,
        bet.stake,
        bet.multiplier
      );
      predictionRef.current = settlement.nextState;
      setPrediction(settlement.nextState);
      savePredictionState(settlement.nextState);
      setPredictionBanner(settlement);
      setFreeBattleWinner(null);
      setStake((prev) => clampStake(prev, settlement.nextState.coins));
      if (settlement.won) arcadeAudio.playPlayerWin();
      else arcadeAudio.playAiWin();
    } else {
      const nextState = recordBattleWinnerOnly(predictionRef.current, winnerAlg);
      predictionRef.current = nextState;
      setPrediction(nextState);
      savePredictionState(nextState);
      setFreeBattleWinner(winnerAlg);
      arcadeAudio.playPlayerWin();
    }
  }, []);

  // Main 60Hz Canvas2D render & simulation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = canvasWrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let viewW = 600;
    let viewH = 600;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      viewW = Math.max(200, Math.floor(rect.width));
      viewH = Math.max(200, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const rawDt = (now - lastTime) * 0.001;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      const nowSec = now * 0.001;

      const maze = mazeRef.current;
      const sol = solutionRef.current;
      const s = simRef.current;
      const curPhase = phaseRef.current;
      const curMode = modeRef.current;
      const editing = editModeRef.current;

      if (maze && sol) {
        const isPlaying = curPhase === 'playing' && !editing;
        const isTitleDemo = curPhase === 'title';

        if (curMode === 'battle' && isPlaying) {
          // Simultaneous AI vs AI Battle loop (BFS, DFS, A*) only when locked in / running
          if (battlePhaseRef.current === 'running') {
            const sims = battleSimsRef.current;
            const allFinished =
              sims.length > 0 && sims.every((b) => b.stage === 'finished');
            const rates = speedSliderToRates(speedRef.current);

            if (!allFinished) {
              s.elapsedMs += dt * 1000;
              const formatted = formatTime(s.elapsedMs);
              if (timerRef.current && formatted !== lastTimerTextRef.current) {
                lastTimerTextRef.current = formatted;
                timerRef.current.textContent = formatted;
              }
            }

            let anyChanged = false;
            for (let i = 0; i < sims.length; i++) {
              const b = sims[i];
              if (b.stage === 'thinking') {
                b.accumExplore += rates.exploreStepsPerSec * dt;
                const steps = Math.floor(b.accumExplore);
                if (steps > 0) {
                  b.accumExplore -= steps;
                  const nextCount = Math.min(
                    b.exploredOrder.length,
                    b.exploredCount + steps
                  );
                  for (let k = b.exploredCount; k < nextCount; k++) {
                    b.exploredTimestamps[k] = nowSec;
                  }
                  if (nextCount !== b.exploredCount) {
                    b.exploredCount = nextCount;
                    anyChanged = true;
                    arcadeAudio.playAiExploreTick();
                  }
                  if (b.exploredCount >= b.exploredOrder.length) {
                    b.stage = 'racing';
                    b.pathReveal = 0;
                    anyChanged = true;
                    arcadeAudio.playAiPathFound();
                  }
                }
              } else if (b.stage === 'racing') {
                b.pathReveal = Math.min(1, b.pathReveal + dt * 2.8);
                b.accumMove += rates.runnerTilesPerSec * dt;
                while (b.accumMove >= 1 && b.pathIndex < b.path.length - 1) {
                  b.accumMove -= 1;
                  b.pathIndex += 1;
                  anyChanged = true;
                  if (b.pathIndex >= b.path.length - 1) {
                    b.stage = 'finished';
                    battleFinishCountRef.current += 1;
                    b.finishOrder = battleFinishCountRef.current;
                    spawnParticles(
                      s.particles,
                      maze.end.c,
                      maze.end.r,
                      b.finishOrder === 1 ? 22 : 8,
                      b.algorithm === 'bfs'
                        ? '#22D3EE'
                        : b.algorithm === 'dfs'
                          ? '#F59E0B'
                          : '#F43F5E',
                      3.2
                    );
                    if (b.finishOrder === 1) {
                      settleBattleWinner(b.algorithm);
                    }
                    break;
                  }
                }
              }

              const targetCell =
                b.path[Math.min(b.pathIndex, b.path.length - 1)] || maze.start;
              const bLerp = 1 - Math.exp(-15 * dt);
              b.x += (targetCell.c - b.x) * bLerp;
              b.y += (targetCell.r - b.y) * bLerp;
            }

            if (anyChanged && now - s.lastHudSyncMs > 90) {
              s.lastHudSyncMs = now;
              setBattleEntries(snapshotBattleEntries(sims));
            }
            if (
              sims.length > 0 &&
              sims.every((b) => b.stage === 'finished') &&
              !battleDoneFlushedRef.current
            ) {
              battleDoneFlushedRef.current = true;
              setBattleEntries(snapshotBattleEntries(sims));
              setBattlePhase('done');
              battlePhaseRef.current = 'done';
            }
          }
        } else if (curMode === 'local2p' && isPlaying && s.winner === null) {
          // Local 2P live timer + dual held-key stepping
          s.elapsedMs += dt * 1000;
          const formatted = formatTime(s.elapsedMs);
          if (timerRef.current && formatted !== lastTimerTextRef.current) {
            lastTimerTextRef.current = formatted;
            timerRef.current.textContent = formatted;
          }
          const h1 = heldDirRef.current;
          if (
            h1.dir &&
            now - h1.pressedAt >= HOLD_INITIAL_DELAY_MS &&
            now - h1.lastStepAt >= HOLD_MOVE_INTERVAL_MS
          ) {
            h1.lastStepAt = now;
            attemptPlayerMove(h1.dir);
          }
          const h2 = heldDir2Ref.current;
          if (
            h2.dir &&
            now - h2.pressedAt >= HOLD_INITIAL_DELAY_MS &&
            now - h2.lastStepAt >= HOLD_MOVE_INTERVAL_MS
          ) {
            h2.lastStepAt = now;
            attemptPlayer2Move(h2.dir);
          }
        } else if (curMode === 'online' && isPlaying) {
          const room = onlineRoomRef.current;
          if (room && room.status === 'racing') {
            s.elapsedMs += dt * 1000;
            const formatted = formatTime(s.elapsedMs);
            if (timerRef.current && formatted !== lastTimerTextRef.current) {
              lastTimerTextRef.current = formatted;
              timerRef.current.textContent = formatted;
            }
            const h1 = heldDirRef.current;
            if (
              h1.dir &&
              now - h1.pressedAt >= HOLD_INITIAL_DELAY_MS &&
              now - h1.lastStepAt >= HOLD_MOVE_INTERVAL_MS
            ) {
              h1.lastStepAt = now;
              attemptPlayerMove(h1.dir);
            }
          }
        } else {
          // Single Race mode OR Title Screen ambient preview
          if (isPlaying && s.winner === null && curMode === 'race') {
            s.elapsedMs += dt * 1000;
            const formatted = formatTime(s.elapsedMs);
            if (timerRef.current && formatted !== lastTimerTextRef.current) {
              lastTimerTextRef.current = formatted;
              timerRef.current.textContent = formatted;
            }

            const held = heldDirRef.current;
            if (
              held.dir &&
              now - held.pressedAt >= HOLD_INITIAL_DELAY_MS &&
              now - held.lastStepAt >= HOLD_MOVE_INTERVAL_MS
            ) {
              held.lastStepAt = now;
              attemptPlayerMove(held.dir);
            }
          }

          if ((isPlaying && s.winner === null && curMode === 'race') || isTitleDemo) {
            const rates = speedSliderToRates(isTitleDemo ? 38 : speedRef.current);

            if (s.aiStage === 'thinking') {
              s.exploredAccum += rates.exploreStepsPerSec * dt;
              const stepsToAdvance = Math.floor(s.exploredAccum);
              if (stepsToAdvance > 0) {
                s.exploredAccum -= stepsToAdvance;
                const prevCount = s.exploredCount;
                const nextCount = Math.min(
                  sol.exploredOrder.length,
                  s.exploredCount + stepsToAdvance
                );
                for (let i = prevCount; i < nextCount; i++) {
                  s.exploredTimestamps[i] = nowSec;
                }
                s.exploredCount = nextCount;
                if (isPlaying && nextCount > prevCount) {
                  arcadeAudio.playAiExploreTick();
                }

                if (s.exploredCount >= sol.exploredOrder.length) {
                  s.aiStage = 'racing';
                  s.aiPathReveal = 0;
                  if (isPlaying) {
                    setAiStatusText('Racing');
                    arcadeAudio.playAiPathFound();
                  }
                }
              }
            } else if (s.aiStage === 'racing') {
              s.aiPathReveal = Math.min(1, s.aiPathReveal + dt * 2.8);

              s.aiMoveAccum += rates.runnerTilesPerSec * dt;
              while (s.aiMoveAccum >= 1 && s.aiPathIndex < sol.path.length - 1) {
                s.aiMoveAccum -= 1;
                s.aiPathIndex += 1;
                s.aiMoves = s.aiPathIndex;
                if (s.aiPathIndex >= sol.path.length - 1) {
                  s.aiStage = 'finished';
                  s.aiFinished = true;
                  s.aiTimeMs = s.elapsedMs;
                  if (isPlaying) {
                    const winner = resolveWinner(s.playerFinished, s.aiFinished);
                    if (winner) {
                      finalizeRace(winner);
                    }
                  }
                  break;
                }
              }
            } else if (isTitleDemo && s.aiStage === 'finished') {
              s.demoResetTimer += dt;
              if (s.demoResetTimer > 1.8) {
                const nextMaze = generateMaze(difficultyRef.current);
                const nextSol = solveMaze(nextMaze, algorithmRef.current);
                mazeRef.current = nextMaze;
                solutionRef.current = nextSol;
                optimalLengthRef.current =
                  algorithmRef.current === 'bfs'
                    ? nextSol.path.length
                    : runBFS(nextMaze).path.length;
                s.playerPos = { ...nextMaze.start };
                s.playerX = nextMaze.start.c;
                s.playerY = nextMaze.start.r;
                s.playerTrail = [{ ...nextMaze.start }];
                s.exploredCount = 1;
                s.exploredAccum = 0;
                if (s.exploredTimestamps.length < nextSol.exploredOrder.length + 16) {
                  s.exploredTimestamps = new Float32Array(
                    nextSol.exploredOrder.length + 64
                  );
                } else {
                  s.exploredTimestamps.fill(0);
                }
                s.exploredTimestamps[0] = nowSec;
                s.aiStage = 'thinking';
                s.aiPathReveal = 0;
                s.aiPathIndex = 0;
                s.aiMoveAccum = 0;
                s.aiX = nextMaze.start.c;
                s.aiY = nextMaze.start.r;
                s.aiMoves = 0;
                s.aiFinished = false;
                s.demoResetTimer = 0;
              }
            }

            if (isPlaying && now - s.lastHudSyncMs > 95) {
              s.lastHudSyncMs = now;
              setAiExploredUi(s.exploredCount);
              setAiMoves(s.aiMoves);
            }
          }
        }

        // Smooth visual interpolation (player 1, player 2 / opponent, AI runner)
        const playerLerp = 1 - Math.exp(-22 * dt);
        s.playerX += (s.playerPos.c - s.playerX) * playerLerp;
        s.playerY += (s.playerPos.r - s.playerY) * playerLerp;

        s.player2X += (s.player2Pos.c - s.player2X) * playerLerp;
        s.player2Y += (s.player2Pos.r - s.player2Y) * playerLerp;

        const targetAiCell =
          sol.path[Math.min(s.aiPathIndex, sol.path.length - 1)] || maze.start;
        const aiLerp = 1 - Math.exp(-15 * dt);
        s.aiX += (targetAiCell.c - s.aiX) * aiLerp;
        s.aiY += (targetAiCell.r - s.aiY) * aiLerp;

        const scaleLerp = 1 - Math.exp(-16 * dt);
        s.playerScaleX += (1 - s.playerScaleX) * scaleLerp;
        s.playerScaleY += (1 - s.playerScaleY) * scaleLerp;
        s.player2ScaleX += (1 - s.player2ScaleX) * scaleLerp;
        s.player2ScaleY += (1 - s.player2ScaleY) * scaleLerp;

        s.bumpFlash = Math.max(0, s.bumpFlash - dt * 5.2);
        let shakeX = 0;
        let shakeY = 0;
        if (s.shakeTimer > 0) {
          s.shakeTimer = Math.max(0, s.shakeTimer - dt);
          const mag = (s.shakeTimer / 0.14) * s.shakeStrength;
          shakeX = (Math.random() - 0.5) * 2 * mag;
          shakeY = (Math.random() - 0.5) * 2 * mag;
        }

        updateParticles(s.particles, dt);

        const isOnline = curMode === 'online' && curPhase !== 'title';
        const activeSlot: 1 | 2 = onlineSlotRef.current ?? 1;
        const oppSlot: 1 | 2 = activeSlot === 1 ? 2 : 1;
        const hasOnlineOpp = Boolean(
          onlineRoomRef.current?.players[oppSlot]
        );

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const renderState: MazeRenderState = {
          maze,
          mode: curPhase === 'title' ? 'race' : curMode,
          phase: curPhase,
          winner: s.winner,
          nowSec,
          playerX: s.playerX,
          playerY: s.playerY,
          playerScaleX: s.playerScaleX,
          playerScaleY: s.playerScaleY,
          playerTrail: s.playerTrail,
          player2X: s.player2X,
          player2Y: s.player2Y,
          player2ScaleX: s.player2ScaleX,
          player2ScaleY: s.player2ScaleY,
          player2Trail: s.player2Trail,
          showPlayer2:
            (curMode === 'local2p' && curPhase !== 'title') ||
            (isOnline && hasOnlineOpp),
          exploredOrder: sol.exploredOrder,
          exploredCount: s.exploredCount,
          exploredTimestamps: s.exploredTimestamps,
          aiStage: s.aiStage,
          aiPath: sol.path,
          aiPathReveal: s.aiPathReveal,
          aiX: s.aiX,
          aiY: s.aiY,
          aiPathIndex: s.aiPathIndex,
          battleRunners:
            curMode === 'battle' && curPhase !== 'title'
              ? battleSimsRef.current
              : undefined,
          editMode: editing,
          hoveredWall: hoveredWallRef.current,
          rejectedWall: rejectedWallRef.current,
          fogOfWar: curMode === 'race' && fogOfWarRef.current,
          shakeX,
          shakeY,
          bumpFlash: s.bumpFlash,
          particles: s.particles,
        };
        renderMazeCanvas(ctx, viewW, viewH, renderState);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptPlayerMove, attemptPlayer2Move, finalizeRace, settleBattleWinner]);

  // Pointer handlers for interactive Edit Walls mode
  const getWallFromPointer = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>): WallEdge | null => {
      const canvas = canvasRef.current;
      const maze = mazeRef.current;
      const layout = getMazeBoardLayout();
      if (!canvas || !maze || !layout) return null;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      return findNearestInternalWall(
        px,
        py,
        layout.ox,
        layout.oy,
        layout.cellSize,
        maze.rows,
        maze.cols
      );
    },
    []
  );

  const tryEditWall = useCallback(
    (edge: WallEdge, targetClosed: boolean) => {
      const maze = mazeRef.current;
      if (!maze) return;
      const key = wallEdgeKey(edge);
      if (dragEditRef.current.lastEdgeKey === key) return;
      dragEditRef.current.lastEdgeKey = key;

      const res = applyWallChange(maze, edge, targetClosed);
      if (!res.ok) {
        rejectedWallRef.current = { edge, untilSec: performance.now() * 0.001 + 0.45 };
        arcadeAudio.playBump();
        flashEditHint(res.reason ?? "Can't edit that wall.");
        return;
      }
      if (res.changed) {
        arcadeAudio.playClick();
      }
    },
    [flashEditHint]
  );

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!editModeRef.current) return;
      const maze = mazeRef.current;
      if (!maze) return;
      const edge = getWallFromPointer(e);
      if (!edge) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const currentlyClosed = getWallState(maze, edge);
      dragEditRef.current = {
        active: true,
        targetClosed: !currentlyClosed,
        lastEdgeKey: null,
      };
      hoveredWallRef.current = edge;
      tryEditWall(edge, !currentlyClosed);
    },
    [getWallFromPointer, tryEditWall]
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!editModeRef.current) {
        hoveredWallRef.current = null;
        return;
      }
      const edge = getWallFromPointer(e);
      if (!wallEdgesEqual(hoveredWallRef.current, edge)) {
        hoveredWallRef.current = edge;
      }
      if (dragEditRef.current.active && edge) {
        tryEditWall(edge, dragEditRef.current.targetClosed);
      }
    },
    [getWallFromPointer, tryEditWall]
  );

  const handleCanvasPointerUp = useCallback(() => {
    dragEditRef.current.active = false;
    dragEditRef.current.lastEdgeKey = null;
  }, []);

  // Actions
  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      arcadeAudio.setEnabled(next);
      if (next) arcadeAudio.playClick();
      return next;
    });
  }, []);

  const handleStart = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    arcadeAudio.playStart();
    if (modeRef.current === 'online') {
      ensureOnlineClient();
    }
    const maze = mazeRef.current ?? generateMaze(difficultyRef.current);
    resetOnMaze(maze, modeRef.current, algorithmRef.current, 'playing', false);
  }, [ensureOnlineClient, resetOnMaze]);

  const handleSelectMode = useCallback(
    (nextMode: GameMode) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      arcadeAudio.playClick();
      const prevMode = modeRef.current;
      if (prevMode === 'online' && nextMode !== 'online') {
        disconnectOnlineClient();
      }
      setMode(nextMode);
      modeRef.current = nextMode;
      const maze = mazeRef.current ?? generateMaze(difficultyRef.current);
      if (phaseRef.current === 'title') {
        resetOnMaze(maze, nextMode, algorithmRef.current, 'title', false);
      } else {
        if (nextMode === 'online') {
          ensureOnlineClient();
        }
        resetOnMaze(maze, nextMode, algorithmRef.current, 'playing', false);
      }
    },
    [disconnectOnlineClient, ensureOnlineClient, resetOnMaze]
  );

  const handleStartBattle = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    const maze = mazeRef.current ?? generateMaze(difficultyRef.current);
    const nowSec = performance.now() * 0.001;
    const clamped = clampStake(stake, predictionRef.current.coins);
    const mult = getDynamicMultipliers(predictionRef.current.algoWins)[selectedPick];

    // Pre-deduct stake if > 0
    if (clamped > 0) {
      const afterStake = placePredictionStake(predictionRef.current, clamped);
      predictionRef.current = afterStake;
      setPrediction(afterStake);
      savePredictionState(afterStake);
    }

    activeBetRef.current = {
      picked: selectedPick,
      stake: clamped,
      multiplier: mult,
    };

    const sims = buildBattleSims(maze, nowSec);
    battleSimsRef.current = sims;
    battleFinishCountRef.current = 0;
    battleDoneFlushedRef.current = false;
    battleSettledRef.current = false;
    simRef.current.elapsedMs = 0;
    simRef.current.particles.forEach((p) => (p.active = false));
    setBattleEntries(snapshotBattleEntries(sims));
    setPredictionBanner(null);
    setFreeBattleWinner(null);
    setEditMode(false);
    editModeRef.current = false;
    setBattlePhase('running');
    battlePhaseRef.current = 'running';
    arcadeAudio.playStart();
  }, [selectedPick, stake]);

  const handleRefillCoins = useCallback(() => {
    const next = refillCoins(predictionRef.current);
    if (next !== predictionRef.current) {
      predictionRef.current = next;
      setPrediction(next);
      savePredictionState(next);
      setStake(Math.min(50, next.coins));
      arcadeAudio.playPlayerWin();
      flashToast('+200 free virtual coins added!');
    }
  }, [flashToast]);

  const handleNewMaze = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    arcadeAudio.playClick();
    if (modeRef.current === 'online' && onlineRoomRef.current) {
      onlineClientRef.current?.requestNewMaze(difficultyRef.current);
      return;
    }
    const maze = generateMaze(difficultyRef.current);
    resetOnMaze(
      maze,
      modeRef.current,
      algorithmRef.current,
      phaseRef.current === 'title' ? 'title' : 'playing',
      modeRef.current === 'online' ? false : editModeRef.current
    );
  }, [resetOnMaze]);

  const handleRematch = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    arcadeAudio.playStart();
    if (modeRef.current === 'online' && onlineRoomRef.current) {
      onlineClientRef.current?.requestRematch();
      return;
    }
    const maze = mazeRef.current ?? generateMaze(difficultyRef.current);
    resetOnMaze(maze, modeRef.current, algorithmRef.current, 'playing', false);
  }, [resetOnMaze]);

  const handleToggleEditMode = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (modeRef.current === 'online') return;
    arcadeAudio.playClick();
    const maze = mazeRef.current ?? generateMaze(difficultyRef.current);
    const nextEdit = !editModeRef.current;
    resetOnMaze(maze, modeRef.current, algorithmRef.current, 'playing', nextEdit);
  }, [resetOnMaze]);

  const handleToggleFogOfWar = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    arcadeAudio.playClick();
    setFogOfWar((prev) => !prev);
  }, []);

  const handleSelectDifficulty = useCallback(
    (nextDiff: DifficultyId) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      arcadeAudio.playClick();
      setDifficulty(nextDiff);
      difficultyRef.current = nextDiff;
      if (modeRef.current === 'online' && onlineRoomRef.current) {
        onlineClientRef.current?.requestNewMaze(nextDiff);
        return;
      }
      const maze = generateMaze(nextDiff);
      resetOnMaze(
        maze,
        modeRef.current,
        algorithmRef.current,
        phaseRef.current === 'title' ? 'title' : 'playing',
        modeRef.current === 'online' ? false : editModeRef.current
      );
    },
    [resetOnMaze]
  );

  const handleSelectAlgorithm = useCallback(
    (nextAlg: AlgorithmId) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      arcadeAudio.playClick();
      setAlgorithm(nextAlg);
      algorithmRef.current = nextAlg;
      const maze = mazeRef.current ?? generateMaze(difficultyRef.current);
      resetOnMaze(
        maze,
        modeRef.current,
        nextAlg,
        phaseRef.current === 'title' ? 'title' : 'playing',
        editModeRef.current
      );
    },
    [resetOnMaze]
  );

  const handleCreateOnlineRoom = useCallback(() => {
    setOnlineError(null);
    const client = ensureOnlineClient();
    client.createRoom(difficultyRef.current);
    arcadeAudio.playClick();
  }, [ensureOnlineClient]);

  const handleJoinOnlineRoom = useCallback(
    (code: string) => {
      setOnlineError(null);
      const client = ensureOnlineClient();
      client.joinRoom(code);
      arcadeAudio.playClick();
    },
    [ensureOnlineClient]
  );

  const handleLeaveOnlineRoom = useCallback(() => {
    onlineClientRef.current?.leaveRoom();
    setOnlineRoom(null);
    onlineRoomRef.current = null;
    setOnlineSlot(null);
    onlineSlotRef.current = null;
    setMpOutcome(null);
    setModalDismissed(false);
    setPhase('playing');
    phaseRef.current = 'playing';
    arcadeAudio.playClick();
  }, []);

  const handleCopyResult = useCallback(
    async (text: string) => {
      const ok = await writeTextToClipboard(text);
      if (ok) {
        setCopied(true);
        arcadeAudio.playClick();
        flashToast('Copied!');
      } else {
        flashToast('Copy failed');
      }
    },
    [flashToast]
  );

  const handleCopyCode = useCallback(
    async (code: string) => {
      const ok = await writeTextToClipboard(code);
      if (ok) {
        arcadeAudio.playClick();
        flashToast(`Room code ${code} copied!`);
      } else {
        flashToast('Copy failed');
      }
    },
    [flashToast]
  );

  const handleReturnTitle = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    arcadeAudio.playClick();
    if (modeRef.current === 'online') {
      disconnectOnlineClient();
    }
    setEditMode(false);
    editModeRef.current = false;
    setModalDismissed(false);
    setPhase('title');
    phaseRef.current = 'title';
  }, [disconnectOnlineClient]);

  // Global keyboard & focus-loss handling
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Allow typing inside form inputs (room code, custom coin stake)
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'm' || e.key === 'M') {
        handleToggleSound();
        return;
      }

      if (phaseRef.current === 'title') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        if (modeRef.current === 'online') {
          if (onlineRoomRef.current) handleRematch();
        } else {
          handleRematch();
        }
        return;
      }

      if (e.key === 'Escape' && phaseRef.current === 'gameover' && !modalDismissed) {
        setModalDismissed(true);
        return;
      }

      if (editModeRef.current) return;

      const curMode = modeRef.current;
      if (curMode === 'local2p') {
        const d1 = wasdToDirection(e.key);
        if (d1) {
          e.preventDefault();
          if (e.repeat) return;
          const now = performance.now();
          heldDirRef.current = { dir: d1, pressedAt: now, lastStepAt: now };
          attemptPlayerMove(d1);
          return;
        }
        const d2 = arrowsToDirection(e.key);
        if (d2) {
          e.preventDefault();
          if (e.repeat) return;
          const now = performance.now();
          heldDir2Ref.current = { dir: d2, pressedAt: now, lastStepAt: now };
          attemptPlayer2Move(d2);
        }
        return;
      }

      if (curMode === 'race' || curMode === 'online') {
        const dir = keyToDirection(e.key);
        if (dir) {
          e.preventDefault();
          if (e.repeat) return;
          const now = performance.now();
          heldDirRef.current = { dir, pressedAt: now, lastStepAt: now };
          attemptPlayerMove(dir);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const curMode = modeRef.current;
      if (curMode === 'local2p') {
        const d1 = wasdToDirection(e.key);
        if (d1 && heldDirRef.current.dir === d1) heldDirRef.current.dir = null;
        const d2 = arrowsToDirection(e.key);
        if (d2 && heldDir2Ref.current.dir === d2) heldDir2Ref.current.dir = null;
        return;
      }
      const dir = keyToDirection(e.key);
      if (dir && heldDirRef.current.dir === dir) {
        heldDirRef.current.dir = null;
      }
    };

    const clearHeld = () => {
      heldDirRef.current.dir = null;
      heldDir2Ref.current.dir = null;
      dragEditRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', clearHeld);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', clearHeld);
    };
  }, [
    attemptPlayerMove,
    attemptPlayer2Move,
    handleRematch,
    handleStart,
    handleToggleSound,
    modalDismissed,
  ]);

  const showGameChrome = phase !== 'title';
  const isBattle = mode === 'battle';
  const isLocal2p = mode === 'local2p';
  const isOnline = mode === 'online';
  const isRace = mode === 'race';
  const showMobileDpad =
    showGameChrome &&
    !editMode &&
    (isRace || (isOnline && onlineRoom?.status === 'racing'));

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col bg-[#080C15] text-slate-100 overflow-x-hidden lg:overflow-hidden">
      {/* Compact Unified Top Scoreboard + Persistent Stats Strip */}
      {showGameChrome && (
        <header className="shrink-0 w-full border-b border-slate-800/90 bg-[#0B1120] px-3 sm:px-5 py-2">
          <div className="max-w-[1440px] mx-auto flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex items-center justify-between gap-2 min-w-0">
              {/* Brand wordmark */}
              <button
                type="button"
                onClick={handleReturnTitle}
                aria-label="Back to title screen"
                className="flex items-center gap-2 text-slate-100 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="font-extrabold text-sm sm:text-base tracking-tight">
                  Maze Race
                </span>
              </button>

              {/* Center Live Match Readout (visible in top row on mobile) */}
              {isBattle ? (
                <div
                  className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm font-mono tabular-nums"
                  aria-label="Battle status"
                >
                  <span className="text-violet-300 font-semibold whitespace-nowrap">
                    AI Battle
                  </span>
                  <div className="px-2 py-0.5 rounded-md bg-[#070B14] border border-slate-800 text-slate-200 font-semibold text-xs sm:text-sm min-w-[58px] text-center">
                    <span ref={timerRef} data-testid="race-timer">
                      00.0s
                    </span>
                  </div>
                </div>
              ) : isLocal2p ? (
                <div
                  className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono tabular-nums"
                  aria-label="Local 2-Player scoreboard"
                >
                  <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold" data-testid="p1-moves">
                    <span className="inline-block w-2 h-2 rounded-full bg-cyan-400" aria-hidden="true" />
                    P1 {playerMoves}
                  </span>
                  <div className="px-2 py-0.5 rounded-md bg-[#070B14] border border-slate-800 text-slate-200 font-semibold text-xs sm:text-sm min-w-[56px] text-center">
                    <span ref={timerRef} data-testid="race-timer">
                      00.0s
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold" data-testid="p2-moves">
                    P2 {player2Moves}
                    <span
                      className="inline-block w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[7px] border-b-amber-400"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              ) : isOnline ? (
                <div
                  className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono tabular-nums"
                  aria-label="Online race scoreboard"
                >
                  <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold" data-testid="online-my-moves">
                    <span className="inline-block w-2 h-2 rounded-full bg-cyan-400" aria-hidden="true" />
                    You {playerMoves}
                  </span>
                  <div className="px-2 py-0.5 rounded-md bg-[#070B14] border border-slate-800 text-slate-200 font-semibold text-xs sm:text-sm min-w-[56px] text-center">
                    <span ref={timerRef} data-testid="race-timer">
                      00.0s
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-rose-300 font-semibold" data-testid="online-opp-moves">
                    Opp {player2Moves}
                    <span className="inline-block w-2 h-2 rotate-45 bg-rose-500" aria-hidden="true" />
                  </span>
                </div>
              ) : (
                <div
                  className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono tabular-nums"
                  aria-label="Scoreboard"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-2 h-2 rounded-full bg-cyan-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-cyan-300 font-semibold hidden sm:inline">You</span>
                    <span
                      className="text-slate-100 font-bold"
                      data-testid="player-wins"
                      title="Player wins"
                    >
                      {scoreboard.playerWins}W
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      className="text-slate-300"
                      data-testid="player-moves"
                      title="Player moves taken"
                    >
                      {playerMoves}{' '}
                      <span className="text-slate-500 text-[11px]">mv</span>
                    </span>
                  </div>

                  <div className="px-2 py-0.5 rounded-md bg-[#070B14] border border-slate-800 text-slate-200 font-semibold text-xs sm:text-sm min-w-[58px] text-center">
                    <span ref={timerRef} data-testid="race-timer">
                      00.0s
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-2 h-2 rotate-45 bg-rose-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-rose-300 font-semibold hidden sm:inline">
                      {ALGORITHMS[algorithm].label}
                    </span>
                    <span
                      className="text-slate-100 font-bold"
                      data-testid="ai-wins"
                      title="AI wins"
                    >
                      {scoreboard.aiWins}W
                    </span>
                    <span className="text-slate-600 hidden md:inline" aria-hidden="true">·</span>
                    <span
                      className="text-violet-300 hidden md:inline"
                      data-testid="ai-explored"
                      title="Cells explored by AI"
                    >
                      {aiExploredUi}{' '}
                      <span className="text-slate-500 text-[11px]">
                        {aiExploredUi === 1 ? 'cell' : 'cells'}
                      </span>
                    </span>
                  </div>
                </div>
              )}

              {/* Mobile utility buttons */}
              <div className="flex sm:hidden items-center gap-1 shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={handleToggleSound}
                  aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                  aria-pressed={soundEnabled}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    soundEnabled
                      ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-[#080C15] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Persistent Stats / Leaderboard Strip + Desktop Utility Buttons */}
            <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px] sm:text-xs font-mono tabular-nums border-t border-slate-800/70 pt-1 sm:border-t-0 sm:pt-0">
              <div
                className="flex items-center gap-2.5 sm:gap-3 text-slate-300"
                aria-label="Player stats"
              >
                <span
                  className="inline-flex items-center gap-1 text-amber-300 font-semibold whitespace-nowrap"
                  data-testid="stats-coins"
                  title="Virtual coins (no real money)"
                >
                  <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {prediction.coins}
                </span>
                <span className="text-slate-700" aria-hidden="true">·</span>
                <span
                  className="inline-flex items-center gap-1 text-violet-300 whitespace-nowrap"
                  data-testid="stats-best-streak"
                  title="Best prediction streak"
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {prediction.bestStreak}x <span className="text-slate-500 hidden md:inline">best</span>
                </span>
                <span className="text-slate-700" aria-hidden="true">·</span>
                <span
                  className="inline-flex items-center gap-1 text-emerald-300 whitespace-nowrap"
                  data-testid="stats-total-wins"
                  title="Total wins"
                >
                  <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {scoreboard.playerWins}W
                </span>
              </div>

              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={handleToggleSound}
                  aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                  aria-pressed={soundEnabled}
                  title={soundEnabled ? 'Sound On (M)' : 'Sound Muted (M)'}
                  className={`p-2 rounded-lg border transition-colors ${
                    soundEnabled
                      ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-[#080C15] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={handleReturnTitle}
                  aria-label="Title screen"
                  title="Title screen"
                  className="p-2 rounded-lg border border-slate-800 bg-[#080C15] text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <Home className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* Main Arena + Dock */}
      <main
        className={`flex-1 min-h-0 w-full ${
          showGameChrome
            ? 'max-w-[1440px] mx-auto px-3 sm:px-5 py-3 lg:py-4 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_328px] gap-3 lg:gap-5'
            : 'relative flex items-stretch'
        }`}
      >
        {/* Canvas Playfield */}
        <div
          ref={canvasWrapRef}
          className={`relative w-full min-h-0 ${
            showGameChrome
              ? 'h-[340px] sm:h-[460px] lg:h-full rounded-xl overflow-hidden border border-slate-800/80 bg-[#070B14]'
              : 'flex-1 h-screen overflow-hidden bg-[#070B14]'
          }`}
        >
          <canvas
            ref={canvasRef}
            data-testid="maze-canvas"
            aria-label={
              editMode
                ? 'Maze Race game board, wall edit mode active'
                : 'Maze Race game board'
            }
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onPointerLeave={() => {
              hoveredWallRef.current = null;
              dragEditRef.current.active = false;
            }}
            className={`block w-full h-full ${
              editMode ? 'cursor-crosshair touch-none' : ''
            }`}
          />

          {/* AI vs AI Prediction Result Animated Banner */}
          {isBattle && showGameChrome && (predictionBanner || freeBattleWinner) && (
            <div
              role="status"
              aria-live="polite"
              data-testid="prediction-banner"
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-10 px-4 py-2.5 rounded-xl border shadow-[0_14px_40px_rgba(0,0,0,0.75)] flex items-center gap-3 max-w-[92%] ${
                predictionBanner
                  ? predictionBanner.won
                    ? 'border-emerald-400/70 bg-[#071F19] text-emerald-100'
                    : 'border-rose-400/60 bg-[#230B14] text-rose-100'
                  : 'border-violet-400/60 bg-[#130D24] text-violet-100'
              }`}
            >
              {predictionBanner ? (
                <>
                  <div className="flex flex-col leading-tight">
                    <span className="font-extrabold text-sm sm:text-base tracking-tight">
                      {predictionBanner.won
                        ? `Nailed it! +${predictionBanner.netChange} coins`
                        : `${ALGORITHMS[predictionBanner.winner].label} took it (-${predictionBanner.stake})`}
                    </span>
                    <span className="text-[11px] font-mono opacity-85 tabular-nums">
                      Picked {ALGORITHMS[predictionBanner.picked].label} · Winner{' '}
                      {ALGORITHMS[predictionBanner.winner].label} · Streak{' '}
                      {predictionBanner.nextState.currentStreak}x
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-col leading-tight">
                  <span className="font-extrabold text-sm tracking-tight">
                    {freeBattleWinner && ALGORITHMS[freeBattleWinner].label} finished first!
                  </span>
                  <span className="text-[11px] font-mono opacity-80">
                    Free watch · Stake coins next round to build a streak
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Subtle waiting banner in Online Room mode */}
          {isOnline &&
            showGameChrome &&
            onlineRoom &&
            onlineRoom.status === 'waiting' && (
              <div
                data-testid="online-waiting-banner"
                className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-4 py-2 rounded-xl border border-emerald-400/50 bg-[#0B1722] text-emerald-100 text-xs font-mono shadow-xl whitespace-nowrap"
              >
                Share code <span className="font-extrabold tracking-widest text-emerald-300">{onlineRoom.code}</span> · Waiting for Player 2…
              </div>
            )}

          {/* Compact hint strip floating politely in post-race inspection mode */}
          {phase === 'gameover' && modalDismissed && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-xl border border-slate-700/90 bg-[#0B1120] px-3 py-2 shadow-xl">
              <button
                type="button"
                onClick={handleRematch}
                className="flex items-center gap-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs px-3 py-1.5 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Rematch
              </button>
              <button
                type="button"
                onClick={handleNewMaze}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs px-3 py-1.5 whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                New Maze
              </button>
            </div>
          )}
        </div>

        {/* Mobile / Tablet On-Screen Arrow Controls */}
        {showMobileDpad && (
          <div className="lg:hidden pt-1 pb-1">
            <DPad onMove={attemptPlayerMove} />
            {isRace && (
              <p className="mt-2 text-center text-[11px] font-mono text-slate-500">
                {aiExploredUi} {aiExploredUi === 1 ? 'cell' : 'cells'} explored · {aiStatusText}
              </p>
            )}
          </div>
        )}

        {/* Side Controls Dock (Desktop) / Stacked below arena (Mobile) */}
        {showGameChrome && (
          <div className="lg:h-full lg:overflow-y-auto flex flex-col gap-2.5">
            <ControlsPanel
              mode={mode}
              difficulty={difficulty}
              algorithm={algorithm}
              speedValue={speedValue}
              editMode={editMode}
              fogOfWar={fogOfWar}
              editHint={editHint}
              battleEntries={battleEntries}
              battlePhase={battlePhase}
              prediction={prediction}
              multipliers={multipliers}
              selectedPick={selectedPick}
              stake={stake}
              onlineConnected={onlineConnected}
              onlineRoom={onlineRoom}
              onlineSlot={onlineSlot}
              onlineError={onlineError}
              howItWorksOpen={howItWorksOpen}
              onSelectMode={handleSelectMode}
              onSelectDifficulty={handleSelectDifficulty}
              onSelectAlgorithm={handleSelectAlgorithm}
              onChangeSpeed={setSpeedValue}
              onToggleEditMode={handleToggleEditMode}
              onToggleFogOfWar={handleToggleFogOfWar}
              onSelectPick={setSelectedPick}
              onChangeStake={(amount) =>
                setStake(clampStake(amount, predictionRef.current.coins))
              }
              onRefillCoins={handleRefillCoins}
              onStartBattle={handleStartBattle}
              onCreateOnlineRoom={handleCreateOnlineRoom}
              onJoinOnlineRoom={handleJoinOnlineRoom}
              onLeaveOnlineRoom={handleLeaveOnlineRoom}
              onCopyCode={handleCopyCode}
              onNewMaze={handleNewMaze}
              onRematch={handleRematch}
              onToggleHowItWorks={() => setHowItWorksOpen((v) => !v)}
            />
            <p className="hidden lg:block text-center text-[11px] font-mono text-slate-500">
              {isBattle
                ? 'R Reset Battle · M Sound'
                : isLocal2p
                  ? 'P1 WASD · P2 Arrows · R Rematch'
                  : isOnline
                    ? 'WASD / Arrows Move · M Sound'
                    : 'Arrows / WASD Move · R Rematch · M Sound'}
            </p>
          </div>
        )}
      </main>

      {/* Title Screen Overlay */}
      {phase === 'title' && (
        <TitleOverlay
          mode={mode}
          difficulty={difficulty}
          algorithm={algorithm}
          onSelectMode={handleSelectMode}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectAlgorithm={handleSelectAlgorithm}
          onStart={handleStart}
        />
      )}

      {/* Solo Race Outcome Modal */}
      {phase === 'gameover' && summary && !modalDismissed && isRace && (
        <OutcomeModal
          summary={summary}
          copied={copied}
          onCopyResult={handleCopyResult}
          onRematch={handleRematch}
          onNewMaze={handleNewMaze}
          onInspect={() => setModalDismissed(true)}
        />
      )}

      {/* Multiplayer Outcome Modal (Local 2P & Online Room) */}
      {phase === 'gameover' &&
        mpOutcome &&
        !modalDismissed &&
        (isLocal2p || isOnline) && (
          <MultiplayerOutcomeModal
            info={mpOutcome}
            copied={copied}
            onCopyResult={handleCopyResult}
            onRematch={handleRematch}
            onNewMaze={handleNewMaze}
            onInspect={() => setModalDismissed(true)}
          />
        )}

      {/* Crisp Toast Notification */}
      {toastText && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-[#0B1722] px-4 py-2.5 text-sm font-semibold text-emerald-200 shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
        >
          <Check className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
          <span>{toastText}</span>
        </div>
      )}
    </div>
  );
}
