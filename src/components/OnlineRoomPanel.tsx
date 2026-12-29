import { useState } from 'react';
import { Check, Copy, LogOut, Plus, RefreshCw, Shuffle, Users } from 'lucide-react';
import { OnlineRoomSnapshot, normalizeRoomCode } from '../game/roomLogic';

interface OnlineRoomPanelProps {
  connected: boolean;
  room: OnlineRoomSnapshot | null;
  mySlot: 1 | 2 | null;
  error: string | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onRematch: () => void;
  onNewMaze: () => void;
  onLeaveRoom: () => void;
  onCopyCode: (code: string) => void;
}

export function OnlineRoomPanel({
  connected,
  room,
  mySlot,
  error,
  onCreateRoom,
  onJoinRoom,
  onRematch,
  onNewMaze,
  onLeaveRoom,
  onCopyCode,
}: OnlineRoomPanelProps) {
  const [joinInput, setJoinInput] = useState('');
  const [codeCopied, setCodeCopied] = useState(false);

  const handleCopy = () => {
    if (!room) return;
    onCopyCode(room.code);
    setCodeCopied(true);
    window.setTimeout(() => setCodeCopied(false), 1600);
  };

  if (room && mySlot) {
    const oppSlot = mySlot === 1 ? 2 : 1;
    const opp = room.players[oppSlot];
    const oppConnected = Boolean(opp?.connected);

    return (
      <div
        className="rounded-lg border border-cyan-500/30 bg-[#080C16] p-3 space-y-2.5"
        data-testid="online-room-active"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Room Code</span>
          </div>
          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Leave online room"
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-300 transition-colors"
          >
            <LogOut className="w-3 h-3" aria-hidden="true" />
            Leave
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0C1425] border border-slate-800 px-3 py-2">
          <span
            className="font-mono text-xl font-bold tracking-[0.22em] text-slate-100"
            data-testid="room-code-display"
          >
            {room.code}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-200 whitespace-nowrap"
          >
            {codeCopied ? (
              <>
                <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                Copy
              </>
            )}
          </button>
        </div>

        <div className="space-y-1 text-[11px] font-mono">
          <div className="flex justify-between text-slate-300">
            <span>You (P{mySlot})</span>
            <span className="text-cyan-300">
              {room.players[mySlot]?.moves ?? 0} mv
            </span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>Opponent (P{oppSlot})</span>
            <span>
              {!opp
                ? 'Waiting…'
                : !oppConnected
                  ? 'Disconnected'
                  : `${opp.moves} mv`}
            </span>
          </div>
        </div>

        {room.status === 'waiting' && (
          <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-md px-2.5 py-1.5">
            Share code <strong>{room.code}</strong> with a friend to start!
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRematch}
            className="flex items-center justify-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 py-2 text-[11px] font-semibold text-cyan-200 whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Rematch
          </button>
          <button
            type="button"
            onClick={onNewMaze}
            className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 py-2 text-[11px] font-semibold text-slate-100 whitespace-nowrap"
          >
            <Shuffle className="w-3 h-3" aria-hidden="true" />
            New Maze
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-lg border border-slate-800/90 bg-[#080C16] p-3 space-y-2.5"
      data-testid="online-room-lobby"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-200">Online Room</span>
        <span className="text-[10px] font-mono text-slate-500">
          {connected ? 'Ready' : 'Connecting…'}
        </span>
      </div>

      <button
        type="button"
        onClick={onCreateRoom}
        className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs py-2.5 px-3 transition-colors whitespace-nowrap"
      >
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        Create 4-Letter Room
      </button>

      <div className="h-px bg-slate-800/80" aria-hidden="true" />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onJoinRoom(normalizeRoomCode(joinInput));
        }}
        className="flex gap-1.5"
      >
        <input
          type="text"
          maxLength={4}
          value={joinInput}
          onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
          placeholder="CODE"
          aria-label="Enter 4-letter room code"
          className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#0C1220] px-2.5 py-2 text-xs font-mono font-bold tracking-[0.18em] text-slate-100 uppercase placeholder:text-slate-600 placeholder:tracking-normal"
        />
        <button
          type="submit"
          disabled={joinInput.length !== 4}
          className="rounded-lg border border-violet-400/50 bg-violet-500/20 hover:bg-violet-500/30 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-2 text-xs font-semibold text-violet-200 transition-colors whitespace-nowrap"
        >
          Join
        </button>
      </form>

      {error && (
        <p
          role="alert"
          className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-md px-2.5 py-1.5"
        >
          {error}
        </p>
      )}
    </div>
  );
}
