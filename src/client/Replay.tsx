import { label, type RoundRecord } from '../shared/rules';
import type { PublicPlayer } from '../shared/protocol';
import { Stone } from './GoBoard';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Full bet history, only available after the game ends. */
export function Replay({
  replay, players, active, onPick,
}: {
  replay: RoundRecord[];
  players: PublicPlayer[];
  active?: number | null;
  onPick?: (round: number | null) => void;
}) {
  const nameOf = (c: 'black' | 'white') => players.find((p) => p.color === c)?.name ?? (c === 'black' ? '黑' : '白');
  return (
    <div className="replay">
      <table>
        <thead>
          <tr>
            <th>輪</th>
            <th>選位</th>
            <th>位置</th>
            <th><Stone color="black" /> {nameOf('black')}</th>
            <th><Stone color="white" /> {nameOf('white')}</th>
          </tr>
        </thead>
        <tbody>
          {replay.map((r) => (
            <tr
              key={r.round}
              className={active === r.round ? 'is-active' : ''}
              onClick={() => onPick?.(active === r.round ? null : r.round)}
            >
              <td className="num">{r.round}</td>
              <td><Stone color={r.selector} />{r.selectTimedOut && <span className="tag">超時</span>}</td>
              <td className="cells">
                {r.cells.map((c, k) => (
                  <span key={c} className={`cell-tag ${r.awarded[k]}`}>{label(c)}</span>
                ))}
              </td>
              {(['black', 'white'] as const).map((col) => (
                <td key={col} className="bets">
                  {r.bets[col].map((b, k) => (
                    <span key={k} className={`bet ${r.awarded[k] === col ? 'won' : ''}`}>{b}</span>
                  ))}
                  <span className="pool">
                    {sum(r.bets[col])}/{r.pointsBefore[col]}
                    {r.betTimedOut[col] && <span className="tag">超時</span>}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="replay-note">每格三個數字對應三個位置，發光嘅係贏咗嗰個位。「用咗／可用」顯示每輪點數。</p>
    </div>
  );
}
