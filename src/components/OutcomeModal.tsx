import { Check, Copy, Eye, RefreshCw, Shuffle } from 'lucide-react';
import { ALGORITHMS, DIFFICULTIES, RaceSummary } from '../game/types';
import { formatShareSummary, formatTime } from '../game/engine';

interface OutcomeModalProps {
  summary: RaceSummary;
  copied: boolean;
  onCopyResult: (text: string) => void;
  onRematch: () => void;
  onNewMaze: () => void;
  onInspect: () => void;
}

export function OutcomeModal({
  summary,
  copied,
  onCopyResult,
  onRematch,
  onNewMaze,
  onInspect,
}: OutcomeModalProps) {
  const isPlayerWin = summary.winner === 'player';
  const isTie = summary.winner === 'tie';

  const heading = isPlayerWin
    ? 'You Won!'
    : isTie
      ? "It's a Tie!"
      : 'AI Won!';

  const subline = isPlayerWin
    ? `You outpaced ${ALGORITHMS[summary.algorithm].label} on a ${DIFFICULTIES[summary.difficulty].sizeLabel} maze.`
    : isTie
      ? `Dead heat against ${ALGORITHMS[summary.algorithm].label}!`
      : `${ALGORITHMS[summary.algorithm].label} reached the finish first on ${DIFFICULTIES[summary.difficulty].sizeLabel}.`;

  const accentBorder = isPlayerWin
    ? 'border-cyan-400/50'
    : isTie
      ? 'border-amber-400/50'
      : 'border-rose-400/50';

  const headingColor = isPlayerWin
    ? 'text-cyan-300'
    : isTie
      ? 'text-amber-300'
      : 'text-rose-300';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(4, 7, 15, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="outcome-heading"
    >
      <div
        className={`w-full max-w-md rounded-2xl border ${accentBorder} bg-[#0B1120] p-6 sm:p-7 shadow-[0_28px_80px_rgba(0,0,0,0.8)]`}
      >
        <div className="text-center mb-6">
          <h2
            id="outcome-heading"
            className={`text-3xl font-extrabold tracking-tight mb-1.5 ${headingColor}`}
          >
            {heading}
          </h2>
          <p className="text-sm text-slate-400">{subline}</p>
        </div>

        {/* Comparison Stats Grid */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div className="rounded-xl bg-[#070B14] border border-cyan-500/25 p-3.5">
            <div className="text-[11px] font-medium text-cyan-300/90 mb-2">
              You
            </div>
            <div className="space-y-1.5 font-mono text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">Moves</span>
                <span className="text-slate-100 font-semibold">
                  {summary.playerMoves}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Time</span>
                <span className="text-slate-100 font-semibold">
                  {summary.playerTimeMs !== null
                    ? formatTime(summary.playerTimeMs)
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#070B14] border border-rose-500/25 p-3.5">
            <div className="text-[11px] font-medium text-rose-300/90 mb-2">
              AI · {ALGORITHMS[summary.algorithm].label}
            </div>
            <div className="space-y-1.5 font-mono text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">Moves</span>
                <span className="text-slate-100 font-semibold">
                  {summary.aiMoves} / {Math.max(0, summary.aiPathLength - 1)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Explored</span>
                <span className="text-violet-300 font-semibold">
                  {summary.aiExploredCount}{' '}
                  {summary.aiExploredCount === 1 ? 'cell' : 'cells'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Optimal Path Context */}
        <div className="flex items-center justify-between text-xs font-mono text-slate-400 border-t border-slate-800/80 pt-3 mb-5 tabular-nums">
          <span>
            Shortest possible path
            {summary.fogOfWar ? ' · Fog of War' : ''}
          </span>
          <span className="text-amber-300 font-semibold">
            {Math.max(0, summary.optimalLength - 1)} moves
          </span>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRematch}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-sm py-3 px-4 transition-colors"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Rematch Same Maze
          </button>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onCopyResult(formatShareSummary(summary))}
              className={`flex items-center justify-center gap-1.5 rounded-xl border font-semibold text-xs py-2.5 px-2 transition-colors whitespace-nowrap ${
                copied
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-100'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Copy Result
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onNewMaze}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-100 font-semibold text-xs py-2.5 px-2 transition-colors whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              New Maze
            </button>
            <button
              type="button"
              onClick={onInspect}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-transparent hover:bg-slate-800/60 text-slate-300 font-semibold text-xs py-2.5 px-2 transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Paths
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
