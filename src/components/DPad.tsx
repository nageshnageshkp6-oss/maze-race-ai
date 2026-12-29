import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { Direction } from '../game/types';

interface DPadProps {
  onMove: (dir: Direction) => void;
  className?: string;
}

export function DPad({ onMove, className = '' }: DPadProps) {
  const btnBase =
    'flex items-center justify-center w-12 h-12 rounded-xl border border-slate-700/90 bg-[#10182B] text-cyan-200 active:bg-cyan-500/30 active:border-cyan-400 active:scale-95 transition-all select-none touch-manipulation shadow-[0_4px_14px_rgba(0,0,0,0.45)]';

  return (
    <div
      className={`grid grid-cols-3 gap-1.5 w-[156px] mx-auto ${className}`}
      role="group"
      aria-label="On-screen movement controls"
    >
      <div />
      <button
        type="button"
        aria-label="Move Up"
        onClick={() => onMove('up')}
        className={btnBase}
      >
        <ArrowUp className="w-5 h-5" aria-hidden="true" />
      </button>
      <div />
      <button
        type="button"
        aria-label="Move Left"
        onClick={() => onMove('left')}
        className={btnBase}
      >
        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Move Down"
        onClick={() => onMove('down')}
        className={btnBase}
      >
        <ArrowDown className="w-5 h-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Move Right"
        onClick={() => onMove('right')}
        className={btnBase}
      >
        <ArrowRight className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}
