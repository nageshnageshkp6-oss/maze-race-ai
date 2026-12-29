import {
  ChevronDown,
  EyeOff,
  PencilLine,
  Play,
  RefreshCw,
  Shuffle,
} from 'lucide-react';
import {
  ALGORITHM_LIST,
  AlgorithmId,
  BattleEntry,
  DIFFICULTY_LIST,
  DifficultyId,
  GameMode,
} from '../game/types';
import { speedSliderToRates } from '../game/engine';
import { PredictionState } from '../game/predictions';
import { OnlineRoomSnapshot } from '../game/roomLogic';
import { BattleTable } from './BattleTable';
import { PredictionPanel } from './PredictionPanel';
import { OnlineRoomPanel } from './OnlineRoomPanel';

interface ControlsPanelProps {
  mode: GameMode;
  difficulty: DifficultyId;
  algorithm: AlgorithmId;
  speedValue: number;
  editMode: boolean;
  fogOfWar: boolean;
  editHint: string | null;
  battleEntries: BattleEntry[];
  battlePhase: 'predict' | 'running' | 'done';
  prediction: PredictionState;
  multipliers: Record<AlgorithmId, number>;
  selectedPick: AlgorithmId;
  stake: number;
  onlineConnected: boolean;
  onlineRoom: OnlineRoomSnapshot | null;
  onlineSlot: 1 | 2 | null;
  onlineError: string | null;
  howItWorksOpen: boolean;
  onSelectMode: (m: GameMode) => void;
  onSelectDifficulty: (d: DifficultyId) => void;
  onSelectAlgorithm: (a: AlgorithmId) => void;
  onChangeSpeed: (val: number) => void;
  onToggleEditMode: () => void;
  onToggleFogOfWar: () => void;
  onSelectPick: (alg: AlgorithmId) => void;
  onChangeStake: (amount: number) => void;
  onRefillCoins: () => void;
  onStartBattle: () => void;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  onLeaveOnlineRoom: () => void;
  onCopyCode: (code: string) => void;
  onNewMaze: () => void;
  onRematch: () => void;
  onToggleHowItWorks: () => void;
}

const MODE_OPTIONS: Array<{ id: GameMode; label: string }> = [
  { id: 'race', label: 'You vs AI' },
  { id: 'battle', label: 'AI vs AI' },
  { id: 'local2p', label: '2P Local' },
  { id: 'online', label: 'Online' },
];

export function ControlsPanel({
  mode,
  difficulty,
  algorithm,
  speedValue,
  editMode,
  fogOfWar,
  editHint,
  battleEntries,
  battlePhase,
  prediction,
  multipliers,
  selectedPick,
  stake,
  onlineConnected,
  onlineRoom,
  onlineSlot,
  onlineError,
  howItWorksOpen,
  onSelectMode,
  onSelectDifficulty,
  onSelectAlgorithm,
  onChangeSpeed,
  onToggleEditMode,
  onToggleFogOfWar,
  onSelectPick,
  onChangeStake,
  onRefillCoins,
  onStartBattle,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onLeaveOnlineRoom,
  onCopyCode,
  onNewMaze,
  onRematch,
  onToggleHowItWorks,
}: ControlsPanelProps) {
  const { exploreStepsPerSec, label: speedLabel } = speedSliderToRates(speedValue);
  const sliderPct = ((speedValue - 1) / 99) * 100;
  const isBattle = mode === 'battle';
  const isLocal2p = mode === 'local2p';
  const isOnline = mode === 'online';
  const isSoloRace = mode === 'race';

  return (
    <aside
      aria-label="Game controls"
      className="flex flex-col gap-3 rounded-xl border border-slate-800/90 bg-[#0D1322] p-4 text-slate-200"
    >
      {/* 2x2 Mode Selector */}
      <div>
        <div className="text-xs font-medium text-slate-400 mb-1.5">Mode</div>
        <div
          className="grid grid-cols-2 gap-1 rounded-lg bg-[#080C16] p-1 border border-slate-800/80"
          role="group"
          aria-label="Game mode"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.id;
            const activeCls =
              opt.id === 'battle'
                ? 'bg-violet-500/25 text-violet-200 border-violet-400/50'
                : opt.id === 'local2p'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45';
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectMode(opt.id)}
                className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors whitespace-nowrap border ${
                  active
                    ? activeCls
                    : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Difficulty / Size */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-medium text-slate-400">Maze Size</span>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            {DIFFICULTY_LIST.find((d) => d.id === difficulty)?.sizeLabel}
          </span>
        </div>
        <div
          className="grid grid-cols-3 gap-1 rounded-lg bg-[#080C16] p-1 border border-slate-800/80"
          role="group"
          aria-label="Difficulty"
        >
          {DIFFICULTY_LIST.map((d) => {
            const active = difficulty === d.id;
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectDifficulty(d.id)}
                className={`rounded-md py-1.5 px-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Online Room Lobby / Active Room */}
      {isOnline && (
        <OnlineRoomPanel
          connected={onlineConnected}
          room={onlineRoom}
          mySlot={onlineSlot}
          error={onlineError}
          onCreateRoom={onCreateOnlineRoom}
          onJoinRoom={onJoinOnlineRoom}
          onRematch={onRematch}
          onNewMaze={onNewMaze}
          onLeaveRoom={onLeaveOnlineRoom}
          onCopyCode={onCopyCode}
        />
      )}

      {/* AI vs AI Prediction + Comparison Table */}
      {isBattle && (
        <>
          <PredictionPanel
            prediction={prediction}
            multipliers={multipliers}
            selectedPick={selectedPick}
            stake={stake}
            battlePhase={battlePhase}
            onSelectPick={onSelectPick}
            onChangeStake={onChangeStake}
            onRefill={onRefillCoins}
            onStartBattle={onStartBattle}
          />
          <BattleTable entries={battleEntries} />
        </>
      )}

      {/* Solo You vs AI Algorithm Selector */}
      {isSoloRace && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-400">
              AI Algorithm
            </span>
            <span className="text-[11px] font-mono text-rose-300/90">
              {ALGORITHM_LIST.find((a) => a.id === algorithm)?.shortName}
            </span>
          </div>
          <div
            className="grid grid-cols-3 gap-1 rounded-lg bg-[#080C16] p-1 border border-slate-800/80"
            role="group"
            aria-label="AI Algorithm"
          >
            {ALGORITHM_LIST.map((a) => {
              const active = algorithm === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectAlgorithm(a.id)}
                  className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-400/45'
                      : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Local 2-Player controls legend */}
      {isLocal2p && (
        <div className="rounded-lg border border-slate-800/90 bg-[#080C16] p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-cyan-300 font-semibold">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-cyan-400" aria-hidden="true" />
              Player 1
            </div>
            <span className="font-mono text-[11px] text-slate-300">WASD keys</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-amber-300 font-semibold">
              <span
                className="inline-block w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[9px] border-b-amber-400"
                aria-hidden="true"
              />
              Player 2
            </div>
            <span className="font-mono text-[11px] text-slate-300">Arrow keys</span>
          </div>
        </div>
      )}

      {/* Optional Modifiers: Edit Walls & Fog of War (hidden in Online Room mode) */}
      {!isOnline && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={editMode}
            onClick={onToggleEditMode}
            className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              editMode
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-800 bg-[#080C16] text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            <PencilLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Edit Walls
          </button>
          <button
            type="button"
            aria-pressed={fogOfWar}
            disabled={!isSoloRace}
            onClick={onToggleFogOfWar}
            title={
              !isSoloRace
                ? 'Fog of War is available in You vs AI mode'
                : 'Hide cells outside a 3-cell radius'
            }
            className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isSoloRace
                ? 'border-slate-800/60 bg-[#080C16]/50 text-slate-600 cursor-not-allowed'
                : fogOfWar
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-800 bg-[#080C16] text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Fog of War
          </button>
        </div>
      )}

      {editMode && !isOnline && (
        <p className="text-[11px] leading-snug text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5">
          {editHint ?? 'Click or drag walls on the maze. Start and Finish stay open.'}
        </p>
      )}

      {/* AI Brain Speed Slider (solo race & battle modes) */}
      {(isSoloRace || isBattle) && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="ai-speed-slider"
              className="text-xs font-medium text-slate-400"
            >
              AI Speed
            </label>
            <span className="text-[11px] font-mono text-violet-300 tabular-nums">
              {speedLabel} · {exploreStepsPerSec}/s
            </span>
          </div>
          <input
            id="ai-speed-slider"
            type="range"
            min={1}
            max={100}
            step={1}
            value={speedValue}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="arcade-slider"
            style={{ ['--slider-pct' as string]: `${sliderPct}%` }}
          />
        </div>
      )}

      {/* Primary Race Actions (hidden in Online Room mode since panel has them) */}
      {!isOnline && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRematch}
            className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              editMode
                ? 'border-emerald-400/70 bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                : 'border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200'
            }`}
          >
            {editMode ? (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {isBattle ? 'Preview' : 'Start Race'}
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {isBattle ? 'Bet Again' : 'Rematch'}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onNewMaze}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-700/80 py-2 px-3 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            New Maze
          </button>
        </div>
      )}

      {/* Collapsible "How the AI Works" disclosure panel */}
      <div className="rounded-lg border border-slate-800/90 bg-[#090E1A] overflow-hidden">
        <button
          type="button"
          aria-expanded={howItWorksOpen}
          onClick={onToggleHowItWorks}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/40 transition-colors"
        >
          <span>How the AI Works</span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              howItWorksOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
        {howItWorksOpen && (
          <div className="px-3 pb-3 pt-0.5 space-y-2 text-xs leading-relaxed text-slate-400 border-t border-slate-800/60">
            {ALGORITHM_LIST.map((item) => (
              <p key={item.id}>
                <span
                  className={`font-semibold ${
                    isSoloRace && item.id === algorithm
                      ? 'text-rose-300'
                      : 'text-slate-200'
                  }`}
                >
                  {item.label}:{' '}
                </span>
                {item.explanation}
              </p>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
