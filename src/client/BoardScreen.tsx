import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { label, type Color } from '../shared/rules';
import type { PublicPlayer, StateMsg } from '../shared/protocol';
import { useCountdown, useRoom } from './net';
import { GoBoard, Stone } from './GoBoard';
import { Replay } from './Replay';

const colorName = (c: Color) => (c === 'black' ? '黑' : '白');

export function BoardScreen({ roomId }: { roomId: string }) {
  const { state, error, online, closedFor, send, offset } = useRoom(roomId, 'board');
  const playUrl = `${location.origin}/r/${roomId}/play`;
  const [qr, setQr] = useState('');
  const [replayRound, setReplayRound] = useState<number | null>(null);

  useEffect(() => {
    QRCode.toDataURL(playUrl, { margin: 1, width: 360, color: { dark: '#110A1C', light: '#F3ECFF' } }).then(setQr);
  }, [playUrl]);

  const g = state?.game;
  const secs = useCountdown(state?.status === 'playing' ? g?.deadline : null, offset);
  const last = g?.rounds.at(-1);

  useEffect(() => setReplayRound(null), [state?.status]);

  const highlight = useMemo(() => {
    if (!g?.replay || replayRound === null) return [];
    return g.replay.find((r) => r.round === replayRound)?.cells ?? [];
  }, [g?.replay, replayRound]);

  if (closedFor) return <Notice title="房間已關閉" body={closedFor} />;
  if (!state) return <Notice title="連線中" body="正在連接荷官伺服器" />;

  const black = state.players.find((p) => p.color === 'black');
  const white = state.players.find((p) => p.color === 'white');
  const [left, right] = state.status === 'lobby' ? [state.players[0], state.players[1]] : [black, white];

  return (
    <div className={`stage is-${state.status}`}>
      <PlayerPanel side="left" p={left} g={g} />

      <main className="stage-center">
        <header className="stage-head">
          {state.status === 'lobby' && <h1 className="display">下注五子棋</h1>}
          {state.status === 'playing' && g && (
            <>
              <h1 className="display round">第 {g.round} 輪</h1>
              <p className="phase">
                <Stone color={g.selector} />
                {g.phase === 'select'
                  ? `${colorName(g.selector)}方選位中`
                  : `雙方秘密下注中`}
              </p>
              <Timer secs={secs} />
            </>
          )}
          {state.status === 'over' && g && (
            <h1 className={`display verdict ${g.winner}`}>
              {g.winner === 'draw' ? '和局' : `${(g.winner === 'black' ? black : white)?.name ?? ''} 勝出`}
            </h1>
          )}
        </header>

        <div className="board-wrap">
          {g ? (
            <GoBoard
              board={g.board}
              selection={g.phase === 'bet' ? g.selection : null}
              fresh={state.status === 'over' && replayRound !== null ? [] : last?.cells}
              freshKey={last?.round}
              highlight={highlight}
              winLines={g.winLines}
              coords
            />
          ) : (
            <Lobby state={state} qr={qr} playUrl={playUrl} onStart={() => send({ t: 'start' })} />
          )}
        </div>

        {state.status === 'playing' && last && (
          <p className="last-round">
            上一輪：
            {last.cells.map((c, k) => (
              <span key={c} className={`cell-tag ${last.awarded[k]}`}>{label(c)}</span>
            ))}
          </p>
        )}
        {error && <p className="toast">{error}</p>}
        {!online && <p className="toast">連線中斷，重新連線中</p>}
      </main>

      {state.status === 'over' && g?.replay ? (
        <aside className="stage-replay">
          <h2 className="display small">覆盤</h2>
          <Replay replay={g.replay} players={state.players} active={replayRound} onPick={setReplayRound} />
          <button className="btn primary" onClick={() => send({ t: 'start' })}>再嚟一局</button>
        </aside>
      ) : (
        <PlayerPanel side="right" p={right} g={g} />
      )}
    </div>
  );
}

function Lobby({ state, qr, playUrl, onStart }: { state: StateMsg; qr: string; playUrl: string; onStart: () => void }) {
  const ready = state.players.length === 2;
  return (
    <div className="lobby">
      {qr && <img className="qr" src={qr} alt="用手機掃描加入" />}
      <p className="lobby-hint">兩位玩家用手機掃描加入</p>
      <p className="lobby-url">{playUrl.replace(/^https?:\/\//, '')}</p>
      <p className="lobby-code">房間代碼 <strong>{state.roomId}</strong></p>
      <button className="btn primary big" disabled={!ready} onClick={onStart}>
        {ready ? '開始對局' : `等待玩家（${state.players.length}/2）`}
      </button>
      {ready && <p className="lobby-hint">開始時會隨機分配黑白，黑方先選位</p>}
    </div>
  );
}

function PlayerPanel({ p, g, side }: { p?: PublicPlayer; g?: StateMsg['game']; side: 'left' | 'right' }) {
  if (!p) {
    return (
      <aside className={`panel ${side} empty`}>
        <p className="panel-wait">空位</p>
      </aside>
    );
  }
  let status = '';
  if (g && p.color && g.phase !== 'over') {
    if (g.phase === 'select') status = g.selector === p.color ? '選位中' : '等待中';
    else status = p.hasBet ? '已下注' : '下注中';
  }
  const stones = g && p.color ? g.board.filter((c) => c === p.color).length : null;
  const isSelector = g?.phase !== 'over' && g?.selector === p.color;
  return (
    <aside className={`panel ${side} ${p.color ?? ''} ${isSelector ? 'is-selector' : ''}`}>
      <div className="panel-stone">
        <Stone color={p.color} size="clamp(48px, 6vw, 96px)" />
      </div>
      <p className="panel-name">{p.name}</p>
      <p className="panel-conn">
        <span className={`dot ${p.connected ? 'on' : 'off'}`} />
        {p.connected ? '已連線' : '離線'}
      </p>
      {status && <p className={`panel-status ${p.hasBet ? 'done' : ''}`}>{status}</p>}
      {stones !== null && (
        <p className="panel-stones">
          <span className="num">{stones}</span> 粒子
        </p>
      )}
    </aside>
  );
}

function Timer({ secs }: { secs: number | null }) {
  if (secs === null) return null;
  const frac = Math.min(1, secs / 90);
  return (
    <div className={`timer ${secs <= 10 ? 'urgent' : ''}`} aria-label={`剩餘 ${secs} 秒`}>
      <svg viewBox="0 0 40 40">
        <circle className="timer-track" cx="20" cy="20" r="17" />
        <circle className="timer-fill" cx="20" cy="20" r="17" style={{ strokeDashoffset: `${(1 - frac) * 106.8}` }} />
      </svg>
      <span className="num">{secs}</span>
    </div>
  );
}

export function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="notice">
      <h1 className="display">{title}</h1>
      <p>{body}</p>
      <a className="btn" href="/">返回首頁</a>
    </div>
  );
}
