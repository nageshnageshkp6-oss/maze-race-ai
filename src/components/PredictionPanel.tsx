import { Coins, Flame, Play, RefreshCw } from 'lucide-react';
import { ALGORITHM_LIST, AlgorithmId } from '../game/types';
import { PredictionState, STAKE_PRESETS } from '../game/predictions';

interface PredictionPanelProps {
  prediction: PredictionState;
  multipliers: Record<AlgorithmId, number>;
  selectedPick: AlgorithmId;
  stake: number;
  battlePhase: 'predict' | 'running' | 'done';
  onSelectPick: (alg: AlgorithmId) => void;
  onChangeStake: (amount: number) => void;
  onRefill: () => void;
  onStartBattle: () => void;
}

const PICK_ACTIVE: Record<AlgorithmId, string> = {
  bfs: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60',
  dfs: 'bg-amber-500/20 text-amber-200 border-amber-400/60',
  astar: 'bg-rose-500/20 text-rose-200 border-rose-400/60',
};

export function PredictionPanel({
  prediction,
  multipliers,
  selectedPick,
  stake,
  battlePhase,
  onSelectPick,
  onChangeStake,
  onRefill,
  onStartBattle,
}: PredictionPanelProps) {
  const locked = battlePhase === 'running';
  const potentialPayout = Math.round(stake * multipliers[selectedPick]);
  const isBroke = prediction.coins === 0;

  return (
    <div
      className="rounded-lg border border-amber-500/25 bg-[#0A0F1D] p-3 space-y-2.5"
      aria-label="Virtual Coin Prediction"
      data-testid="prediction-panel"
    >
      {/* Header + Disclaimer */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
          <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Coin Prediction</span>
        </div>
        <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
          Virtual Points · No Real Money
        </span>
      </div>

      {/* Balance + Streak + Refill */}
      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
        <div className="flex items-center gap-2">
          <span className="text-slate-100 font-bold" data-testid="coin-balance">
            {prediction.coins} coins
          </span>
          {prediction.currentStreak > 0 && (
            <span className="inline-flex items-center gap-0.5 text-amber-300 text-[11px]">
              <Flame className="w-3 h-3" aria-hidden="true" />
              {prediction.currentStreak}x
            </span>
          )}
        </div>
        {isBroke && (
          <button
            type="button"
            onClick={onRefill}
            className="rounded-md border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 px-2 py-1 text-[11px] font-semibold text-emerald-200 transition-colors whitespace-nowrap"
          >
            Refill +200
          </button>
        )}
      </div>

      {/* Pick Algorithm + Dynamic Payout Multiplier */}
      <div>
        <div className="text-[11px] text-slate-400 mb-1">
          Pick who finishes 1st
        </div>
        <div
          className="grid grid-cols-3 gap-1"
          role="group"
          aria-label="Pick algorithm to win"
        >
          {ALGORITHM_LIST.map((a) => {
            const active = selectedPick === a.id;
            return (
              <button
                key={a.id}
                type="button"
                disabled={locked}
                aria-pressed={active}
                onClick={() => onSelectPick(a.id)}
                className={`rounded-md border py-1.5 px-1 text-center transition-colors disabled:opacity-60 ${
                  active
                    ? PICK_ACTIVE[a.id]
                    : 'border-slate-800 bg-[#070B14] text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-bold leading-tight">{a.label}</div>
                <div className="font-mono text-[10px] opacity-85 tabular-nums">
                  {multipliers[a.id].toFixed(1)}x
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Stake Controls */}
      <div>
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
          <span>Stake</span>
          <span className="font-mono text-emerald-300 tabular-nums">
            {stake > 0 ? `Win ${potentialPayout}` : 'Free watch'}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {STAKE_PRESETS.map((amt) => {
            const active = stake === amt;
            const disabled = locked || amt > prediction.coins;
            return (
              <button
                key={amt}
                type="button"
                disabled={disabled}
                onClick={() => onChangeStake(active ? 0 : amt)}
                className={`rounded-md border py-1.5 text-[11px] font-mono font-semibold tabular-nums transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  active
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-[#070B14] text-slate-300 hover:border-slate-700'
                }`}
              >
                {amt}
              </button>
            );
          })}
          <input
            type="number"
            min={0}
            max={prediction.coins}
            disabled={locked}
            value={stake === 0 ? '' : stake}
            placeholder="0"
            aria-label="Custom coin stake"
            onChange={(e) => {
              const raw = e.target.value === '' ? 0 : Number(e.target.value);
              if (Number.isFinite(raw)) {
                onChangeStake(Math.max(0, Math.min(Math.floor(raw), prediction.coins)));
              }
            }}
            className="w-full rounded-md border border-slate-800 bg-[#070B14] px-1.5 py-1 text-center text-[11px] font-mono text-slate-100 placeholder:text-slate-600 tabular-nums disabled:opacity-50"
          />
        </div>
      </div>

      {/* Primary Action */}
      <button
        type="button"
        disabled={locked}
        onClick={onStartBattle}
        className={`w-full flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed ${
          battlePhase === 'done'
            ? 'bg-violet-500/25 hover:bg-violet-500/35 text-violet-200 border border-violet-400/50'
            : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
        }`}
      >
        {battlePhase === 'running' ? (
          <>Running Battle…</>
        ) : battlePhase === 'done' ? (
          <>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {stake > 0 ? `Lock ${stake} & Re-run` : 'Re-run Battle'}
          </>
        ) : (
          <>
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {stake > 0 ? `Lock ${stake} & Start` : 'Watch Free Battle'}
          </>
        )}
      </button>
    </div>
  );
}
