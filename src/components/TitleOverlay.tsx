import {
  ALGORITHM_LIST,
  AlgorithmId,
  DIFFICULTY_LIST,
  DifficultyId,
  GameMode,
} from '../game/types';

interface TitleOverlayProps {
  mode: GameMode;
  difficulty: DifficultyId;
  algorithm: AlgorithmId;
  onSelectMode: (m: GameMode) => void;
  onSelectDifficulty: (d: DifficultyId) => void;
  onSelectAlgorithm: (a: AlgorithmId) => void;
  onStart: () => void;
}

export function TitleOverlay({
  mode,
  difficulty,
  algorithm,
  onSelectMode,
  onSelectDifficulty,
  onSelectAlgorithm,
  onStart,
}: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 pt-8 pb-3 sm:pb-4 pointer-events-none">
      {/* Subtle top spacer for centered monument balance */}
      <div className="h-4" aria-hidden="true" />

      {/* Main Title Card (translucent solid dark tint, NO backdrop-blur over live canvas) */}
      <div
        className="pointer-events-auto w-full max-w-md rounded-2xl border border-slate-700/75 px-7 py-7 sm:px-9 sm:py-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.72)]"
        style={{ backgroundColor: 'rgba(10, 15, 28, 0.96)' }}
      >
        {/* Bespoke inline SVG Title Lockup */}
        <div className="flex flex-col items-center mb-5">
          <svg
            viewBox="0 0 280 76"
            className="w-64 sm:w-72 h-auto mb-1.5"
            role="img"
            aria-label="Maze Race: You vs. AI"
          >
            {/* Geometric mini-maze emblem */}
            <g transform="translate(8, 12)">
              <rect
                x="0"
                y="0"
                width="48"
                height="48"
                rx="8"
                fill="#0D1526"
                stroke="#22D3EE"
                strokeWidth="2.5"
              />
              <path
                d="M12 12 H28 V24 H16 V36 H36"
                fill="none"
                stroke="#22D3EE"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="12" r="3.6" fill="#34D399" />
              <rect
                x="32.5"
                y="32.5"
                width="7"
                height="7"
                rx="1.5"
                transform="rotate(45 36 36)"
                fill="#FBBF24"
              />
              <circle cx="28" cy="24" r="2.8" fill="#F43F5E" />
            </g>
            {/* Title lettering */}
            <text
              x="70"
              y="38"
              fill="#F8FAFC"
              fontFamily="Outfit, system-ui, sans-serif"
              fontWeight="800"
              fontSize="32"
              letterSpacing="-0.02em"
            >
              Maze Race
            </text>
            <text
              x="72"
              y="58"
              fill="#22D3EE"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
              fontSize="12.5"
              letterSpacing="0.16em"
            >
              YOU VS. AI
            </text>
          </svg>
          <p className="text-sm text-slate-400">
            Outrun pathfinding algorithms and watch them think live.
          </p>
        </div>

        {/* 2x2 Mode selector */}
        <div className="mb-3.5 text-left">
          <div className="text-xs font-medium text-slate-400 mb-1.5">Mode</div>
          <div
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800"
            role="group"
            aria-label="Select game mode"
          >
            <button
              type="button"
              onClick={() => onSelectMode('race')}
              className={`rounded-lg py-2 px-2 text-xs font-semibold transition-all whitespace-nowrap border ${
                mode === 'race'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              You vs AI
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('battle')}
              className={`rounded-lg py-2 px-2 text-xs font-semibold transition-all whitespace-nowrap border ${
                mode === 'battle'
                  ? 'bg-violet-500/25 text-violet-200 border-violet-400/50'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              AI vs AI Coins
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('local2p')}
              className={`rounded-lg py-2 px-2 text-xs font-semibold transition-all whitespace-nowrap border ${
                mode === 'local2p'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              2P Local
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('online')}
              className={`rounded-lg py-2 px-2 text-xs font-semibold transition-all whitespace-nowrap border ${
                mode === 'online'
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              Online Room
            </button>
          </div>
        </div>

        {/* Difficulty quick-select */}
        <div className="mb-3.5 text-left">
          <div className="text-xs font-medium text-slate-400 mb-1.5">Maze size</div>
          <div
            className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800"
            role="group"
            aria-label="Select maze difficulty"
          >
            {DIFFICULTY_LIST.map((d) => {
              const active = difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDifficulty(d.id)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 px-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                      : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/70'
                  }`}
                >
                  <span>{d.label}</span>
                  <span className="font-mono text-[10px] opacity-70">
                    {d.sizeLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* AI algorithm quick-select (only in You vs AI mode) */}
        {mode === 'race' && (
          <div className="mb-5 text-left">
            <div className="text-xs font-medium text-slate-400 mb-1.5">AI opponent</div>
            <div
              className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800"
              role="group"
              aria-label="Select AI algorithm"
            >
              {ALGORITHM_LIST.map((a) => {
                const active = algorithm === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onSelectAlgorithm(a.id)}
                    className={`rounded-lg py-2 px-2 text-xs font-semibold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-rose-500/20 text-rose-200 border border-rose-400/50 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                        : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    {a.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className={`w-full rounded-xl font-bold text-base py-3.5 px-6 transition-all whitespace-nowrap mt-1 ${
            mode === 'battle'
              ? 'bg-violet-400 hover:bg-violet-300 text-slate-950 shadow-[0_0_28px_rgba(167,139,250,0.42)]'
              : mode === 'local2p'
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_0_28px_rgba(251,191,36,0.38)]'
                : mode === 'online'
                  ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_0_28px_rgba(52,211,153,0.38)]'
                  : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.42)]'
          } active:scale-[0.985]`}
        >
          {mode === 'battle'
            ? 'Enter Battle Arena'
            : mode === 'local2p'
              ? 'Start 2P Race'
              : mode === 'online'
                ? 'Open Online Lobby'
                : 'Start Race'}
        </button>
      </div>

      {/* Single flat bottom control hint */}
      <p className="text-xs font-mono text-slate-400/90 tracking-wide">
        WASD or Arrows Move · Space Start · M Sound
      </p>
    </div>
  );
}
