import type { Cell, Color, GamePhase, RoundRecord } from './rules';

export type Role = 'board' | 'player';

// ---- client → server ----
export type ClientMsg =
  | { t: 'join'; name: string; token?: string } // player only
  | { t: 'start' } // board or seated player; also used for rematch
  | { t: 'select'; cells: number[] }
  | { t: 'bet'; bets: number[] }
  | { t: 'ping' };

// ---- server → client ----
export interface PublicPlayer {
  seat: number;
  name: string;
  color: Color | null;
  connected: boolean;
  hasBet: boolean;
}

/** What everyone may see about a finished round: NO bet amounts. */
export interface PublicRound {
  round: number;
  selector: Color;
  cells: [number, number, number];
  awarded: [Color, Color, Color];
}

export interface PublicGame {
  board: Cell[];
  round: number;
  selector: Color;
  phase: GamePhase;
  selection: [number, number, number] | null;
  deadline: number | null;
  winner: Color | 'draw' | null;
  winLines: number[][];
  rounds: PublicRound[];
  /** Full bet history — only present once the game is over. */
  replay?: RoundRecord[];
}

export interface MyView {
  seat: number;
  color: Color | null;
  points: number | null;
  myBet: number[] | null;
  /** Your own bets so far (never the opponent's). */
  myRounds: { round: number; pointsBefore: number; bets: number[] }[];
}

export interface StateMsg {
  t: 'state';
  serverNow: number;
  roomId: string;
  status: 'lobby' | 'playing' | 'over';
  players: PublicPlayer[];
  spectators: number;
  game: PublicGame | null;
  me?: MyView;
}

export type ServerMsg =
  | StateMsg
  | { t: 'joined'; token: string; seat: number }
  | { t: 'error'; message: string }
  | { t: 'pong' };

export const ROOM_ID_RE = /^[A-Z0-9]{4,12}$/;
