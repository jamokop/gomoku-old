// 下注五子棋 (Point Gomoku) — pure rules engine, no I/O.
// Rules follow The Devil's Plan: Dead Again, episode 13.

export const SIZE = 13;
export const POINTS_PER_ROUND = 10;
export const SELECT_MS = 90_000;
export const BET_MS = 90_000;

export type Color = 'black' | 'white';
export type Cell = Color | null;

export const other = (c: Color): Color => (c === 'black' ? 'white' : 'black');

/** Directions: horizontal, vertical, diagonal ↘, anti-diagonal ↙ */
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export interface RoundRecord {
  round: number;
  selector: Color;
  cells: [number, number, number];
  pointsBefore: Record<Color, number>;
  bets: Record<Color, [number, number, number]>;
  awarded: [Color, Color, Color];
  selectTimedOut: boolean;
  betTimedOut: Record<Color, boolean>;
}

export type GamePhase = 'select' | 'bet' | 'over';

export interface GameState {
  board: Cell[];
  round: number;
  selector: Color;
  phase: GamePhase;
  selection: [number, number, number] | null;
  points: Record<Color, number>;
  bets: Record<Color, [number, number, number] | null>;
  history: RoundRecord[];
  winner: Color | 'draw' | null;
  winLines: number[][]; // cells of the winning five(s)
  // internal flags for the current round
  selectTimedOut: boolean;
  betTimedOut: Record<Color, boolean>;
}

export const idx = (r: number, c: number) => r * SIZE + c;
export const rc = (i: number): [number, number] => [Math.floor(i / SIZE), i % SIZE];
const inBounds = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** Human label like "G7" (column letter A–M, row 1–13 from the top). */
export const label = (i: number) => {
  const [r, c] = rc(i);
  return String.fromCharCode(65 + c) + (r + 1);
};

export function newGame(firstSelector: Color = 'black'): GameState {
  const g: GameState = {
    board: Array(SIZE * SIZE).fill(null),
    round: 1,
    selector: firstSelector,
    phase: 'select',
    selection: null,
    points: { black: POINTS_PER_ROUND, white: POINTS_PER_ROUND },
    bets: { black: null, white: null },
    history: [],
    winner: null,
    winLines: [],
    selectTimedOut: false,
    betTimedOut: { black: false, white: false },
  };
  if (!firstFreeTriple(g.board)) {
    g.phase = 'over';
    g.winner = 'draw';
  }
  return g;
}

/** Normalise and validate three cells: must be empty, distinct, and consecutive in a straight line. */
export function normaliseTriple(board: Cell[], cells: number[]): [number, number, number] | null {
  if (!Array.isArray(cells) || cells.length !== 3) return null;
  if (!cells.every((x) => Number.isInteger(x) && x >= 0 && x < SIZE * SIZE)) return null;
  if (new Set(cells).size !== 3) return null;
  if (cells.some((x) => board[x] !== null)) return null;
  const sorted = [...cells].sort((a, b) => a - b) as [number, number, number];
  const [a, b, c] = sorted.map(rc);
  const dr = b[0] - a[0];
  const dc = b[1] - a[1];
  const okDir = DIRS.some(([r, cc]) => r === dr && cc === dc);
  if (!okDir) return null;
  if (c[0] - b[0] !== dr || c[1] - b[1] !== dc) return null;
  return sorted;
}

/** First free triple reading from the top-left (row-major, then direction order). */
export function firstFreeTriple(board: Cell[]): [number, number, number] | null {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of DIRS) {
        const r2 = r + 2 * dr;
        const c2 = c + 2 * dc;
        if (!inBounds(r2, c2)) continue;
        const t = [idx(r, c), idx(r + dr, c + dc), idx(r2, c2)];
        if (t.every((x) => board[x] === null)) return normaliseTriple(board, t);
      }
    }
  }
  return null;
}

export type Result<T = GameState> = { ok: true; state: T } | { ok: false; error: string };

export function select(g: GameState, by: Color, cells: number[], timedOut = false): Result {
  if (g.phase !== 'select') return { ok: false, error: '而家唔係選位階段' };
  if (by !== g.selector) return { ok: false, error: '今輪唔係你選位' };
  const t = normaliseTriple(g.board, cells);
  if (!t) return { ok: false, error: '要揀三個連住（橫／直／斜）嘅空位' };
  return {
    ok: true,
    state: { ...g, selection: t, phase: 'bet', bets: { black: null, white: null }, selectTimedOut: timedOut },
  };
}

export function selectTimeout(g: GameState): GameState {
  const t = firstFreeTriple(g.board)!; // existence guaranteed by phase invariant
  const r = select(g, g.selector, t, true);
  return r.ok ? r.state : g;
}

export function validateBets(points: number, bets: unknown): [number, number, number] | null {
  if (!Array.isArray(bets) || bets.length !== 3) return null;
  if (!bets.every((b) => Number.isInteger(b) && b >= 1)) return null;
  const sum = (bets as number[]).reduce((a, b) => a + b, 0);
  if (sum > points) return null;
  return bets as [number, number, number];
}

/** Place a bet. If both players have bet, the round resolves automatically. */
export function bet(g: GameState, by: Color, bets: unknown, timedOut = false): Result {
  if (g.phase !== 'bet') return { ok: false, error: '而家唔係下注階段' };
  if (g.bets[by]) return { ok: false, error: '你今輪已經落咗注' };
  const v = validateBets(g.points[by], bets);
  if (!v) return { ok: false, error: `每個位最少 1 點，總數唔可以超過 ${g.points[by]} 點` };
  let next: GameState = {
    ...g,
    bets: { ...g.bets, [by]: v },
    betTimedOut: { ...g.betTimedOut, [by]: timedOut },
  };
  if (next.bets.black && next.bets.white) next = resolve(next);
  return { ok: true, state: next };
}

/** Bet timeout: anyone who hasn't bet bets 1 on each spot. */
export function betTimeout(g: GameState): GameState {
  let s = g;
  for (const c of ['black', 'white'] as Color[]) {
    if (s.phase === 'bet' && !s.bets[c]) {
      const r = bet(s, c, [1, 1, 1], true);
      if (r.ok) s = r.state;
    }
  }
  return s;
}

export const carryOver = (points: number, spent: number) => Math.floor((points - spent) / 2);

function resolve(g: GameState): GameState {
  const sel = g.selection!;
  const bB = g.bets.black!;
  const bW = g.bets.white!;
  const nonSelector = other(g.selector);
  const board = g.board.slice();
  const awarded = sel.map((cell, k) => {
    const w: Color = bB[k] > bW[k] ? 'black' : bW[k] > bB[k] ? 'white' : nonSelector;
    board[cell] = w;
    return w;
  }) as [Color, Color, Color];

  const record: RoundRecord = {
    round: g.round,
    selector: g.selector,
    cells: sel,
    pointsBefore: { ...g.points },
    bets: { black: bB, white: bW },
    awarded,
    selectTimedOut: g.selectTimedOut,
    betTimedOut: { ...g.betTimedOut },
  };

  const spent = (b: number[]) => b.reduce((a, x) => a + x, 0);
  const points = {
    black: POINTS_PER_ROUND + carryOver(g.points.black, spent(bB)),
    white: POINTS_PER_ROUND + carryOver(g.points.white, spent(bW)),
  };

  const fivesB = exactFives(board, 'black');
  const fivesW = exactFives(board, 'white');
  let winner: GameState['winner'] = null;
  let winLines: number[][] = [];
  if (fivesB.length || fivesW.length) {
    if (fivesB.length !== fivesW.length) winner = fivesB.length > fivesW.length ? 'black' : 'white';
    else winner = nonSelector;
    winLines = winner === 'black' ? fivesB : fivesW;
  }

  const base: GameState = {
    ...g,
    board,
    points,
    history: [...g.history, record],
    selection: null,
    bets: { black: null, white: null },
    selectTimedOut: false,
    betTimedOut: { black: false, white: false },
    winLines,
  };
  if (winner) return { ...base, phase: 'over', winner };
  if (!firstFreeTriple(board)) return { ...base, phase: 'over', winner: 'draw' };
  return { ...base, phase: 'select', round: g.round + 1, selector: other(g.selector) };
}

/** All maximal runs of exactly five stones of the given colour (overlines don't count). */
export function exactFives(board: Cell[], color: Color): number[][] {
  const lines: number[][] = [];
  for (const [dr, dc] of DIRS) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[idx(r, c)] !== color) continue;
        // only start at the beginning of a run
        const pr = r - dr;
        const pc = c - dc;
        if (inBounds(pr, pc) && board[idx(pr, pc)] === color) continue;
        const run: number[] = [];
        let rr = r;
        let cc = c;
        while (inBounds(rr, cc) && board[idx(rr, cc)] === color) {
          run.push(idx(rr, cc));
          rr += dr;
          cc += dc;
        }
        if (run.length === 5) lines.push(run);
      }
    }
  }
  return lines;
}
