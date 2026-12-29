import { ALGORITHMS, AlgorithmId, BattleEntry } from '../game/types';

interface BattleTableProps {
  entries: BattleEntry[];
}

function AlgoShape({ id }: { id: AlgorithmId }) {
  if (id === 'bfs') {
    return (
      <span
        className="inline-block w-2.5 h-2.5 rounded-full bg-cyan-400 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (id === 'dfs') {
    return (
      <span
        className="inline-block w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[9px] border-b-amber-400 shrink-0"
        aria-hidden="true"
      />
    );
  }
  return (
    <span
      className="inline-block w-2.5 h-2.5 rotate-45 rounded-[1px] bg-rose-500 shrink-0"
      aria-hidden="true"
    />
  );
}

const TEXT_COLOR: Record<AlgorithmId, string> = {
  bfs: 'text-cyan-300',
  dfs: 'text-amber-300',
  astar: 'text-rose-300',
};

function formatMs(ms: number): string {
  if (ms < 1) return `${ms.toFixed(2)}`;
  if (ms < 10) return `${ms.toFixed(2)}`;
  return `${ms.toFixed(1)}`;
}

export function BattleTable({ entries }: BattleTableProps) {
  const allFound = entries.every((e) => e.stage !== 'thinking');
  const minExplored = allFound
    ? Math.min(...entries.map((e) => e.totalExplored))
    : Infinity;
  const minPath = allFound
    ? Math.min(...entries.map((e) => Math.max(0, e.pathLength - 1)))
    : Infinity;

  return (
    <div
      className="rounded-lg border border-slate-800/90 bg-[#080C16] overflow-hidden"
      aria-label="AI vs AI live comparison table"
      data-testid="battle-table"
    >
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-800/80 text-[10px] font-medium text-slate-500">
            <th className="py-2 pl-3 pr-1.5 font-medium">AI</th>
            <th className="py-2 px-1.5 text-right font-medium">Cells</th>
            <th className="py-2 px-1.5 text-right font-medium">Path</th>
            <th className="py-2 pl-1.5 pr-3 text-right font-medium">ms</th>
          </tr>
        </thead>
        <tbody className="font-mono text-xs tabular-nums divide-y divide-slate-800/60">
          {entries.map((e) => {
            const pathMoves = Math.max(0, e.pathLength - 1);
            const bestExplored = allFound && e.totalExplored === minExplored;
            const bestPath = allFound && pathMoves === minPath;
            return (
              <tr key={e.algorithm} className="hover:bg-slate-800/25 transition-colors">
                <td className="py-2 pl-3 pr-1.5">
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <AlgoShape id={e.algorithm} />
                    <span className={`font-semibold ${TEXT_COLOR[e.algorithm]}`}>
                      {ALGORITHMS[e.algorithm].label}
                    </span>
                    {e.finishOrder === 1 && (
                      <span
                        className="text-[10px] text-amber-300/90 font-normal"
                        title="First to finish"
                      >
                        1st
                      </span>
                    )}
                  </div>
                </td>
                <td
                  className={`py-2 px-1.5 text-right ${
                    bestExplored ? 'text-emerald-300 font-bold' : 'text-slate-200'
                  }`}
                >
                  {e.exploredCount}
                </td>
                <td
                  className={`py-2 px-1.5 text-right ${
                    bestPath ? 'text-emerald-300 font-bold' : 'text-slate-300'
                  }`}
                >
                  {e.stage === 'thinking' ? '—' : pathMoves}
                </td>
                <td className="py-2 pl-1.5 pr-3 text-right text-slate-400">
                  {formatMs(e.computeMs)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
