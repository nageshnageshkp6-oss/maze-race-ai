import { DifficultyId, Direction } from './types';
import { OnlineRoomSnapshot } from './roomLogic';

export type OnlineEvent =
  | { type: 'connected' }
  | { type: 'disconnected' }
  | { type: 'room:joined'; code: string; slot: 1 | 2; room: OnlineRoomSnapshot }
  | { type: 'room:state'; room: OnlineRoomSnapshot; event?: string; slot?: 1 | 2 }
  | { type: 'room:error'; error: string }
  | { type: 'room:left' };

export class OnlineRoomClient {
  private ws: WebSocket | null = null;
  private onEvent: (ev: OnlineEvent) => void;
  private pending: string[] = [];
  private closedManually = false;

  constructor(onEvent: (ev: OnlineEvent) => void) {
    this.onEvent = onEvent;
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.closedManually = false;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.onEvent({ type: 'connected' });
      while (this.pending.length > 0 && ws.readyState === WebSocket.OPEN) {
        const next = this.pending.shift()!;
        ws.send(next);
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as OnlineEvent;
        this.onEvent(parsed);
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
      }
      if (!this.closedManually) {
        this.onEvent({ type: 'disconnected' });
      }
    };

    ws.onerror = () => {
      // Handled gracefully by onclose
    };
  }

  private send(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
      return;
    }
    this.pending.push(raw);
    this.connect();
  }

  createRoom(difficulty: DifficultyId): void {
    this.send({ type: 'room:create', difficulty });
  }

  joinRoom(code: string): void {
    this.send({ type: 'room:join', code });
  }

  sendMove(dir: Direction): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:move', dir }));
  }

  requestRematch(): void {
    this.send({ type: 'room:rematch' });
  }

  requestNewMaze(difficulty: DifficultyId): void {
    this.send({ type: 'room:new-maze', difficulty });
  }

  leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room:leave' }));
    }
  }

  disconnect(): void {
    this.closedManually = true;
    this.pending = [];
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
