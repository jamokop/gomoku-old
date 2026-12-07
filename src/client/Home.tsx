import { useState } from 'react';
import { newRoomId } from './net';
import { GoBoard } from './GoBoard';
import { SIZE } from '../shared/rules';

// a small decorative position: a contested line with a gold triple
const demo = Array(SIZE * SIZE).fill(null) as ('black' | 'white' | null)[];
[[6, 4], [6, 5], [5, 6], [7, 7]].forEach(([r, c]) => (demo[r * SIZE + c] = 'black'));
[[6, 6], [5, 5], [7, 5], [4, 7]].forEach(([r, c]) => (demo[r * SIZE + c] = 'white'));
const demoSel = [6 * SIZE + 7, 6 * SIZE + 8, 6 * SIZE + 9];

export function Home() {
  const [code, setCode] = useState('');
  const go = (path: string) => (location.href = path);
  return (
    <div className="home">
      <div className="home-board" aria-hidden>
        <GoBoard board={demo} selection={demoSel} />
      </div>
      <div className="home-copy">
        <h1 className="display huge">下注五子棋</h1>
        <p className="lede">先連五子者勝。但係每粒子都要用點數秘密競投回來。</p>
        <ul className="rules">
          <li>選位者每輪圈出三個連住嘅空位，雙方秘密將點數分落三個位。</li>
          <li>每個位出價高者落子；同分歸非選位者。</li>
          <li>每輪新收 10 點，冇用嘅點數只可以帶一半落下輪。</li>
          <li>要剛好五子連成一線，六子或以上唔計。</li>
        </ul>
        <button className="btn primary big" onClick={() => go(`/r/${newRoomId()}`)}>開新局</button>
        <p className="muted small">喺電腦或電視開新局做大螢幕，兩位玩家再用手機掃 QR code 加入。</p>
        <form
          className="join-code"
          onSubmit={(e) => {
            e.preventDefault();
            const id = code.trim().toUpperCase();
            if (/^[A-Z0-9]{4,12}$/.test(id)) go(`/r/${id}/play`);
          }}
        >
          <label htmlFor="code">有房間代碼？</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="例如 K7Q2XM" maxLength={12} autoCapitalize="characters" />
          <button className="btn">用手機加入</button>
        </form>
      </div>
    </div>
  );
}
