import { SIZE, rc, type Cell } from '../shared/rules';

interface Props {
  board: Cell[];
  /** Confirmed triple for this round (gold line). */
  selection?: number[] | null;
  /** Phone-side picks before confirming. */
  picks?: number[];
  /** Cells placed in the most recent round, animated in. */
  fresh?: number[];
  freshKey?: string | number;
  /** Cells to highlight (replay / win line). */
  highlight?: number[];
  winLines?: number[][];
  onCell?: (i: number) => void;
  coords?: boolean;
  className?: string;
}

const STAR = [3, 6, 9];
const PAD = 1;
const at = (i: number) => {
  const [r, c] = rc(i);
  return { x: c + PAD, y: r + PAD };
};

export function GoBoard({ board, selection, picks, fresh = [], freshKey, highlight = [], winLines = [], onCell, coords, className }: Props) {
  const span = SIZE - 1 + PAD * 2;
  const freshSet = new Set(fresh);
  const winSet = new Set(winLines.flat());
  const hl = new Set(highlight);

  const line = (cells: number[] | null | undefined, cls: string) => {
    if (!cells || cells.length < 2) return null;
    const s = [...cells].sort((a, b) => a - b);
    const a = at(s[0]);
    const b = at(s[s.length - 1]);
    return <line className={cls} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
  };

  return (
    <svg className={`goboard ${className ?? ''}`} viewBox={`0 0 ${span} ${span}`} role="img" aria-label="13 乘 13 棋盤">
      <rect className="gb-felt" x={0.06} y={0.06} width={span - 0.12} height={span - 0.12} rx={0.3} />
      <g className="gb-grid">
        {Array.from({ length: SIZE }, (_, k) => (
          <g key={k}>
            <line x1={PAD} y1={k + PAD} x2={SIZE - 1 + PAD} y2={k + PAD} />
            <line x1={k + PAD} y1={PAD} x2={k + PAD} y2={SIZE - 1 + PAD} />
          </g>
        ))}
        {STAR.flatMap((r) => STAR.map((c) => <circle key={`${r}-${c}`} className="gb-star" cx={c + PAD} cy={r + PAD} r={0.09} />))}
      </g>
      {coords && (
        <g className="gb-coords">
          {Array.from({ length: SIZE }, (_, k) => (
            <g key={k}>
              <text x={k + PAD} y={0.56}>{String.fromCharCode(65 + k)}</text>
              <text x={0.5} y={k + PAD + 0.11}>{k + 1}</text>
            </g>
          ))}
        </g>
      )}
      {line(selection, 'gb-ley')}
      {selection?.map((i) => {
        const p = at(i);
        return <circle key={`s${i}`} className="gb-ley-dot" cx={p.x} cy={p.y} r={0.3} />;
      })}
      {line(picks?.length === 3 ? picks : null, 'gb-pick-line')}
      {picks?.map((i) => {
        const p = at(i);
        return <circle key={`p${i}`} className="gb-pick" cx={p.x} cy={p.y} r={0.32} />;
      })}
      <g key={freshKey}>
        {board.map((cell, i) => {
          if (!cell) return null;
          const p = at(i);
          const isFresh = freshSet.has(i);
          const order = isFresh ? fresh.indexOf(i) : 0;
          return (
            <g key={i} className={`gb-stone-wrap ${isFresh ? 'is-fresh' : ''}`} style={{ ['--d' as string]: `${order * 260}ms` }}>
              {isFresh && <circle className="gb-flash" cx={p.x} cy={p.y} r={0.46} />}
              <circle
                className={`gb-stone ${cell} ${winSet.has(i) ? 'is-win' : ''} ${hl.has(i) ? 'is-hl' : ''}`}
                cx={p.x}
                cy={p.y}
                r={0.44}
              />
            </g>
          );
        })}
      </g>
      {highlight.filter((i) => !board[i]).map((i) => {
        const p = at(i);
        return <circle key={`h${i}`} className="gb-pick" cx={p.x} cy={p.y} r={0.32} />;
      })}
      {onCell && (
        <g className="gb-hit">
          {board.map((_, i) => {
            const p = at(i);
            return <rect key={i} x={p.x - 0.5} y={p.y - 0.5} width={1} height={1} onClick={() => onCell(i)} />;
          })}
        </g>
      )}
    </svg>
  );
}

export function Stone({ color, size = '1em' }: { color: 'black' | 'white' | null; size?: string }) {
  return <span className={`stone-chip ${color ?? 'none'}`} style={{ width: size, height: size }} aria-hidden />;
}
