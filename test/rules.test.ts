import { describe, it, expect } from 'vitest';
import {
  newGame, select, bet, betTimeout, selectTimeout, normaliseTriple, firstFreeTriple,
  exactFives, carryOver, idx, SIZE, GameState, Color, Cell, label,
} from '../src/shared/rules';

const ok = (r: ReturnType<typeof select>) => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

/** Play a full round: selector picks cells, both bet. */
function round(g: GameState, cells: number[], b: number[], w: number[]) {
  g = ok(select(g, g.selector, cells));
  g = ok(bet(g, 'black', b));
  g = ok(bet(g, 'white', w));
  return g;
}

describe('selection', () => {
  const empty: Cell[] = Array(SIZE * SIZE).fill(null);
  it('accepts horizontal, vertical, diagonal and anti-diagonal triples in any order', () => {
    expect(normaliseTriple(empty, [idx(0, 2), idx(0, 0), idx(0, 1)])).toEqual([0, 1, 2]);
    expect(normaliseTriple(empty, [idx(0, 0), idx(1, 0), idx(2, 0)])).not.toBeNull();
    expect(normaliseTriple(empty, [idx(3, 3), idx(4, 4), idx(5, 5)])).not.toBeNull();
    expect(normaliseTriple(empty, [idx(3, 5), idx(4, 4), idx(5, 3)])).not.toBeNull();
  });
  it('rejects gaps, bends, row wrap-around, duplicates and occupied cells', () => {
    expect(normaliseTriple(empty, [idx(0, 0), idx(0, 1), idx(0, 3)])).toBeNull();
    expect(normaliseTriple(empty, [idx(0, 0), idx(0, 1), idx(1, 1)])).toBeNull();
    expect(normaliseTriple(empty, [idx(0, 11), idx(0, 12), idx(1, 0)])).toBeNull(); // wrap
    expect(normaliseTriple(empty, [idx(1, 12), idx(2, 0), idx(3, 1)])).toBeNull(); // fake diagonal via wrap
    expect(normaliseTriple(empty, [0, 0, 1])).toBeNull();
    const b = empty.slice(); b[1] = 'black';
    expect(normaliseTriple(b, [0, 1, 2])).toBeNull();
  });
  it('only the selector may select', () => {
    const g = newGame('black');
    expect(select(g, 'white', [0, 1, 2]).ok).toBe(false);
    expect(select(g, 'black', [0, 1, 2]).ok).toBe(true);
  });
  it('timeout picks the first free triple from top-left', () => {
    let g = newGame('black');
    g = selectTimeout(g);
    expect(g.selection).toEqual([0, 1, 2]);
    expect(g.selectTimedOut).toBe(true);
  });
});

describe('betting', () => {
  it('requires at least 1 per spot, integers, total within points', () => {
    const g = ok(select(newGame(), 'black', [0, 1, 2]));
    expect(bet(g, 'black', [0, 5, 5]).ok).toBe(false);
    expect(bet(g, 'black', [1.5, 1, 1]).ok).toBe(false);
    expect(bet(g, 'black', [4, 4, 3]).ok).toBe(false); // 11 > 10
    expect(bet(g, 'black', [8, 1, 1]).ok).toBe(true);
  });
  it('cannot bet twice', () => {
    const g = ok(bet(ok(select(newGame(), 'black', [0, 1, 2])), 'black', [1, 1, 1]));
    expect(bet(g, 'black', [1, 1, 1]).ok).toBe(false);
  });
  it('higher bid wins each spot; ties go to the non-selector', () => {
    let g = newGame('black');
    g = round(g, [idx(6, 5), idx(6, 6), idx(6, 7)], [5, 3, 2], [4, 3, 3]);
    expect(g.board[idx(6, 5)]).toBe('black');
    expect(g.board[idx(6, 6)]).toBe('white'); // tie → non-selector (white)
    expect(g.board[idx(6, 7)]).toBe('white');
    expect(g.history[0].awarded).toEqual(['black', 'white', 'white']);
  });
  it('bet timeout bids 1-1-1 for whoever has not bet', () => {
    let g = ok(select(newGame('black'), 'black', [0, 1, 2]));
    g = ok(bet(g, 'black', [2, 2, 2]));
    g = betTimeout(g);
    expect(g.history[0].bets.white).toEqual([1, 1, 1]);
    expect(g.history[0].betTimedOut.white).toBe(true);
  });
});

describe('points carry-over', () => {
  it('carries half of unspent points, rounded down (host example: 5 → 2)', () => {
    expect(carryOver(10, 5)).toBe(2);
    expect(carryOver(10, 3)).toBe(3);
  });
  it('minimum betting from 10 plateaus at 16: 10 → 13 → 15 → 16 → 16', () => {
    let g = newGame('black');
    const seen: number[] = [g.points.black];
    for (let r = 0; r < 4; r++) {
      const row = r * 2;
      g = round(g, [idx(row, 0), idx(row, 1), idx(row, 2)], [1, 1, 1], [1, 1, 1]);
      seen.push(g.points.black);
    }
    expect(seen).toEqual([10, 13, 15, 16, 16]);
  });
  it('selector alternates every round', () => {
    let g = newGame('white');
    expect(g.selector).toBe('white');
    g = round(g, [0, 1, 2], [1, 1, 1], [1, 1, 1]);
    expect(g.selector).toBe('black');
    expect(g.round).toBe(2);
  });
});

describe('winning', () => {
  const board = (stones: [number, number, Color][]) => {
    const b: Cell[] = Array(SIZE * SIZE).fill(null);
    for (const [r, c, col] of stones) b[idx(r, c)] = col;
    return b;
  };
  it('finds exactly-five lines and ignores overlines', () => {
    const five = board([0, 1, 2, 3, 4].map((c) => [5, c, 'black'] as [number, number, Color]));
    expect(exactFives(five, 'black')).toHaveLength(1);
    const six = board([0, 1, 2, 3, 4, 5].map((c) => [5, c, 'black'] as [number, number, Color]));
    expect(exactFives(six, 'black')).toHaveLength(0);
    const diag = board([0, 1, 2, 3, 4].map((k) => [k + 2, 10 - k, 'white'] as [number, number, Color]));
    expect(exactFives(diag, 'white')).toHaveLength(1);
  });

  function setup(stones: [number, number, Color][], selector: Color): GameState {
    const g = newGame(selector);
    for (const [r, c, col] of stones) g.board[idx(r, c)] = col;
    return g;
  }

  it('completing five ends the game', () => {
    // black has 2 in row 6 (cols 0,1); round gives black cols 2,3,4
    let g = setup([[6, 0, 'black'], [6, 1, 'black']], 'black');
    g = round(g, [idx(6, 2), idx(6, 3), idx(6, 4)], [4, 3, 3], [1, 1, 1]);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe('black');
    expect(g.winLines[0].map(label)).toEqual(['A7', 'B7', 'C7', 'D7', 'E7']);
  });

  it('making six does not win', () => {
    let g = setup([[6, 0, 'black'], [6, 1, 'black'], [6, 2, 'black']], 'black');
    g = round(g, [idx(6, 3), idx(6, 4), idx(6, 5)], [4, 3, 3], [1, 1, 1]);
    expect(g.phase).toBe('select');
    expect(g.winner).toBeNull();
  });

  it('simultaneous fives: more lines wins', () => {
    // black: two lines needing (6,4); white: one line needing (8,4)... all within one triple vertical col 4 rows 6-8
    const stones: [number, number, Color][] = [
      [6, 0, 'black'], [6, 1, 'black'], [6, 2, 'black'], [6, 3, 'black'], // row 6 needs (6,4)
      [2, 4, 'black'], [3, 4, 'black'], [4, 4, 'black'], [5, 4, 'black'], // col 4 needs (6,4)
      [8, 0, 'white'], [8, 1, 'white'], [8, 2, 'white'], [8, 3, 'white'], // row 8 needs (8,4)
    ];
    let g = setup(stones, 'black');
    // (7,4) is the middle; give it to white so black col doesn't extend to six
    g = round(g, [idx(6, 4), idx(7, 4), idx(8, 4)], [5, 1, 1], [1, 2, 5]);
    expect(g.board[idx(6, 4)]).toBe('black');
    expect(g.board[idx(8, 4)]).toBe('white');
    expect(g.winner).toBe('black'); // 2 lines vs 1
  });

  it('simultaneous fives with equal count: non-selector wins', () => {
    const stones: [number, number, Color][] = [
      [6, 0, 'black'], [6, 1, 'black'], [6, 2, 'black'], [6, 3, 'black'],
      [8, 0, 'white'], [8, 1, 'white'], [8, 2, 'white'], [8, 3, 'white'],
    ];
    let g = setup(stones, 'black');
    g = round(g, [idx(6, 4), idx(7, 4), idx(8, 4)], [5, 1, 1], [1, 2, 5]);
    expect(g.winner).toBe('white'); // black was selector
  });

  it('draw when no three consecutive empty cells remain', () => {
    const g = newGame('black');
    // pattern with runs of at most 2 in every direction → no fives anywhere
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) g.board[idx(r, c)] = (r * 2 + c) % 4 < 2 ? 'black' : 'white';
    expect(exactFives(g.board, 'black')).toHaveLength(0);
    expect(exactFives(g.board, 'white')).toHaveLength(0);
    for (const c of [0, 1, 2]) g.board[idx(0, c)] = null; // open exactly one triple
    expect(firstFreeTriple(g.board)).toEqual([0, 1, 2]);
    const after = round(g, [0, 1, 2], [1, 1, 1], [1, 1, 1]);
    expect(after.phase).toBe('over');
    expect(after.winner).toBe('draw');
  });
});
