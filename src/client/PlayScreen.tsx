import { useEffect, useMemo, useState } from 'react';
import { DIRS, carryOver, label, normaliseTriple, rc, idx, type Color } from '../shared/rules';
import { savedName, useCountdown, useRoom } from './net';
import { GoBoard, Stone } from './GoBoard';
import { Replay } from './Replay';
import { Notice } from './BoardScreen';

const colorName = (c: Color) => (c === 'black' ? '黑' : '白');

export function PlayScreen({ roomId }: { roomId: string }) {
  const room = useRoom(roomId, 'player');
  const { state, error, online, closedFor, seated, send, join, offset } = room;
  const [name, setName] = useState(savedName());

  if (closedFor) return <Notice title="已斷線" body={closedFor} />;
  if (!state) return <Notice title="連線中" body="正在連接荷官伺服器" />;

  const me = state.me;
  const g = state.game;

  // ---- not seated: join form ----
  if (!seated || !me) {
    return (
      <div className="phone">
        <h1 className="display">下注五子棋</h1>
        <p className="muted">房間 {state.roomId}</p>
        <form
          className="join"
          onSubmit={(e) => {
            e.preventDefault();
            join(name.trim());
          }}
        >
          <label htmlFor="name">你嘅名</label>
          <input id="name" value={name} maxLength={12} autoComplete="nickname" onChange={(e) => setName(e.target.value)} placeholder="例如：元英" />
          <button className="btn primary big" disabled={state.status !== 'lobby' || state.players.length >= 2}>
            入座
          </button>
        </form>
        {(state.status !== 'lobby' || state.players.length >= 2) && (
          <p className="muted">兩個座位已經坐滿。你可以打開 <a href={`/r/${roomId}`}>大螢幕畫面</a> 觀戰。</p>
        )}
        {error && <p className="toast">{error}</p>}
      </div>
    );
  }

  const opp = state.players.find((p) => p.seat !== me.seat);

  return (
    <div className={`phone ${me.color ?? ''}`}>
      <header className="phone-head">
        <div className="me">
          <Stone color={me.color} size="28px" />
          <span>{state.players[me.seat]?.name}</span>
        </div>
        {me.points !== null && state.status === 'playing' && (
          <div className="my-points">
            <span className="num">{me.points}</span>
            <span className="muted">點</span>
          </div>
        )}
      </header>

      {state.status === 'lobby' && (
        <section className="phone-wait">
          <h2 className="display small">已入座</h2>
          <p className="muted">
            {opp ? `對手：${opp.name}` : '等待另一位玩家加入'}
          </p>
          <button className="btn primary big" disabled={!opp} onClick={() => send({ t: 'start' })}>
            開始對局
          </button>
          <p className="muted small">開始時隨機分配黑白，黑方先選位。</p>
        </section>
      )}

      {state.status === 'playing' && g && me.color && (
        <PlayingView key={`${g.round}-${g.phase}`} state={state} myColor={me.color} send={send} offset={offset} />
      )}

      {state.status === 'over' && g?.replay && (
        <section className="phone-over">
          <h2 className={`display verdict ${g.winner === 'draw' ? 'draw' : g.winner === me.color ? 'win' : 'lose'}`}>
            {g.winner === 'draw' ? '和局' : g.winner === me.color ? '你贏咗' : '你輸咗'}
          </h2>
          <GoBoard board={g.board} winLines={g.winLines} />
          <Replay replay={g.replay} players={state.players} />
          <button className="btn primary big" onClick={() => send({ t: 'start' })}>再嚟一局</button>
        </section>
      )}

      {error && <p className="toast" role="alert">{error}</p>}
      {!online && <p className="toast">連線中斷，重新連線中</p>}
    </div>
  );
}

type Props = {
  state: NonNullable<ReturnType<typeof useRoom>['state']>;
  myColor: Color;
  send: ReturnType<typeof useRoom>['send'];
  offset: { current: number };
};

function PlayingView({ state, myColor, send, offset }: Props) {
  const g = state.game!;
  const me = state.me!;
  const secs = useCountdown(g.deadline, offset);
  const iSelect = g.selector === myColor;
  const last = g.rounds.at(-1);

  return (
    <section className="phone-play">
      <div className="phone-round">
        <span className="display small">第 {g.round} 輪</span>
        <span className={`phone-secs num ${secs !== null && secs <= 10 ? 'urgent' : ''}`}>{secs ?? ''}s</span>
      </div>
      {g.phase === 'select' && iSelect && <SelectView board={g.board} onConfirm={(cells) => send({ t: 'select', cells })} />}
      {g.phase === 'select' && !iSelect && (
        <>
          <p className="phase-msg">對手（{colorName(g.selector)}方）揀緊位，你係非選位者：同分嘅位會歸你。</p>
          <GoBoard board={g.board} fresh={last?.cells} freshKey={last?.round} coords />
        </>
      )}
      {g.phase === 'bet' && g.selection && (
        me.myBet ? (
          <>
            <p className="phase-msg">已下注 {me.myBet.join(' / ')}，等緊對手。</p>
            <GoBoard board={g.board} selection={g.selection} coords />
          </>
        ) : (
          <BetView
            board={g.board}
            cells={g.selection}
            points={me.points ?? 0}
            iSelect={iSelect}
            onConfirm={(bets) => send({ t: 'bet', bets })}
          />
        )
      )}
      {me.myRounds.length > 0 && (
        <details className="my-history">
          <summary>我嘅下注紀錄</summary>
          <ol>
            {me.myRounds.map((r) => {
              const pub = g.rounds.find((x) => x.round === r.round)!;
              return (
                <li key={r.round}>
                  <span className="num">#{r.round}</span>
                  {pub.cells.map((c, k) => (
                    <span key={c} className={`cell-tag ${pub.awarded[k]}`}>
                      {label(c)} <b className="num">{r.bets[k]}</b>
                    </span>
                  ))}
                  <span className="muted">（共 {r.pointsBefore}）</span>
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </section>
  );
}

function SelectView({ board, onConfirm }: { board: (Color | null)[]; onConfirm: (cells: number[]) => void }) {
  const [picks, setPicks] = useState<number[]>([]);
  const triple = useMemo(() => (picks.length === 3 ? normaliseTriple(board, picks) : null), [board, picks]);

  const tap = (i: number) => {
    if (board[i]) return;
    if (picks.includes(i)) return setPicks(picks.filter((p) => p !== i));
    let next = [...picks, i];
    if (next.length > 3) next = [i];
    // two taps two steps apart → fill the middle automatically
    if (next.length === 2) {
      const [a, b] = next.map(rc);
      const dr = b[0] - a[0];
      const dc = b[1] - a[1];
      if (Math.max(Math.abs(dr), Math.abs(dc)) === 2 && DIRS.some(([r, c]) => (r === dr / 2 && c === dc / 2) || (r === -dr / 2 && c === -dc / 2))) {
        const mid = idx(a[0] + dr / 2, a[1] + dc / 2);
        if (!board[mid]) next = [next[0], mid, next[1]];
      }
    }
    if (next.length === 3 && !normaliseTriple(board, next)) next = [i];
    setPicks(next);
  };

  return (
    <>
      <p className="phase-msg">輪到你選位：揀三個連住（橫、直或斜）嘅空位。撳頭尾兩點會自動補中間。</p>
      <GoBoard board={board} picks={picks} onCell={tap} coords />
      <div className="actions">
        <button className="btn" onClick={() => setPicks([])} disabled={!picks.length}>重揀</button>
        <button className="btn primary" disabled={!triple} onClick={() => triple && onConfirm(triple)}>
          {triple ? `確認選位 ${triple.map(label).join(' ')}` : `已揀 ${picks.length}/3`}
        </button>
      </div>
    </>
  );
}

function BetView({
  board, cells, points, iSelect, onConfirm,
}: {
  board: (Color | null)[];
  cells: number[];
  points: number;
  iSelect: boolean;
  onConfirm: (bets: number[]) => void;
}) {
  const [bets, setBets] = useState([1, 1, 1]);
  const total = bets.reduce((a, b) => a + b, 0);
  const left = points - total;
  const set = (k: number, v: number) => setBets(bets.map((b, j) => (j === k ? Math.max(1, Math.min(v, b + left)) : b)));
  useEffect(() => { navigator.vibrate?.(60); }, []);

  return (
    <>
      <GoBoard board={board} selection={cells} coords className="compact" />
      <p className="phase-msg">
        秘密下注：每個位最少 1 點。{iSelect ? '你係選位者，同分會輸。' : '你係非選位者，同分歸你。'}
      </p>
      <div className="bets-form">
        {cells.map((c, k) => (
          <div className="bet-row" key={c}>
            <span className="cell-label num">{label(c)}</span>
            <button className="step" aria-label={`${label(c)} 減 1`} onClick={() => set(k, bets[k] - 1)} disabled={bets[k] <= 1}>−</button>
            <span className="bet-val num">{bets[k]}</span>
            <button className="step" aria-label={`${label(c)} 加 1`} onClick={() => set(k, bets[k] + 1)} disabled={left <= 0}>+</button>
            <button className="step all" onClick={() => set(k, bets[k] + left)} disabled={left <= 0}>全押</button>
          </div>
        ))}
      </div>
      <p className="bet-summary">
        用 <b className="num">{total}</b> / {points} 點，剩 <b className="num">{left}</b>，下輪帶走{' '}
        <b className="num">{carryOver(points, total)}</b>（下輪共 <b className="num">{10 + carryOver(points, total)}</b>）
      </p>
      <button className="btn primary big" onClick={() => onConfirm(bets)}>確認下注</button>
    </>
  );
}

