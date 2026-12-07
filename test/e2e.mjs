// End-to-end bot game against a running `wrangler dev` (default http://127.0.0.1:8787).
// Usage: node test/e2e.mjs [baseUrl]
const BASE = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/^http/, 'ws');
const ROOM = 'E2E' + Math.random().toString(36).slice(2, 7).toUpperCase();
const SIZE = 13;
const idx = (r, c) => r * SIZE + c;
let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.error('✗', msg); } else console.log('✓', msg); };

function client(role) {
  const ws = new WebSocket(`${BASE}/ws/${ROOM}?role=${role}`);
  const c = { ws, msgs: [], last: null, waiters: [] };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    c.msgs.push(m);
    if (m.t === 'state') c.last = m;
    c.waiters = c.waiters.filter((w) => !w(m));
  };
  c.open = new Promise((res) => (ws.onopen = res));
  c.send = (m) => ws.send(JSON.stringify(m));
  c.wait = (pred, ms = 5000) => new Promise((res, rej) => {
    if (c.last && pred(c.last)) return res(c.last);
    const t = setTimeout(() => rej(new Error('timeout waiting for message')), ms);
    c.waiters.push((m) => (pred(m) ? (clearTimeout(t), res(m), true) : false));
  });
  return c;
}

const board = client('board');
const p1 = client('player');
const p2 = client('player');
await Promise.all([board.open, p1.open, p2.open]);

p1.send({ t: 'join', name: '鄭元英' });
const j1 = await p1.wait((m) => m.t === 'joined');
p2.send({ t: 'join', name: 'XITSUH' });
const j2 = await p2.wait((m) => m.t === 'joined');
const third = client('player');
await third.open;
third.send({ t: 'join', name: 'extra' });
const e3 = await third.wait((m) => m.t === 'error');
check(/已滿/.test(e3.message), 'third player is rejected: ' + e3.message);
third.ws.close();

board.send({ t: 'start' });
await board.wait((m) => m.t === 'state' && m.status === 'playing');
await p1.wait((m) => m.t === 'state' && m.status === 'playing' && m.me?.color);
await p2.wait((m) => m.t === 'state' && m.status === 'playing' && m.me?.color);

const players = [p1, p2];
const byColor = (col) => players.find((p) => p.last.me.color === col);
const black = byColor('black');
const white = byColor('white');
check(black && white && black !== white, 'colours assigned randomly to two different players');
check(board.last.game.selector === 'black' && board.last.game.deadline > board.last.serverNow, 'black selects first with a 90s deadline');

// wrong player selecting
white.send({ t: 'select', cells: [0, 1, 2] });
const err = await white.wait((m) => m.t === 'error');
check(/唔係你選位/.test(err.message), 'non-selector cannot select');

async function playRound(selector, cells, bBets, wBets) {
  const r0 = board.last.game.round;
  selector.send({ t: 'select', cells });
  await board.wait((m) => m.t === 'state' && m.game?.phase === 'bet');
  black.send({ t: 'bet', bets: bBets });
  await board.wait((m) => m.t === 'state' && m.players.some((p) => p.hasBet));
  white.send({ t: 'bet', bets: wBets });
  const done = (m) => m.t === 'state' && (m.game.round > r0 || m.game.phase === 'over');
  const [st] = await Promise.all([board.wait(done), black.wait(done), white.wait(done)]);
  return st;
}

let s = await playRound(black, [idx(6, 0), idx(6, 1), idx(6, 2)], [4, 3, 3], [1, 1, 1]);
check([0, 1, 2].every((c) => s.game.board[idx(6, c)] === 'black'), 'round 1: black wins all three spots');
check(s.game.selector === 'white', 'round 2: selector alternates to white');

// mid-game privacy checks
const boardJson = JSON.stringify(board.msgs.filter((m) => m.t === 'state'));
check(!/"bets"/.test(boardJson) && !/"replay"/.test(boardJson) && !/"points"/.test(boardJson), 'big screen never received bets or points mid-game');
const whiteJson = JSON.stringify(white.msgs.filter((m) => m.t === 'state'));
check(!/\[4,3,3\]/.test(whiteJson), "white never saw black's bets mid-game");
check(white.last.me.myRounds[0].bets.join() === '1,1,1', 'white sees own bet history');
check(black.last.me.points === 10 && white.last.me.points === 13, 'carry-over: black 10 (spent all), white 13 (7 left → 3)');

// reconnect black with token
const blackToken = black === p1 ? j1.token : j2.token;
if (blackToken) {
  black.ws.close();
  await board.wait((m) => m.t === 'state' && m.players.some((p) => !p.connected));
  const again = client('player');
  await again.open;
  again.send({ t: 'join', name: 'x', token: blackToken });
  const st = await again.wait((m) => m.t === 'state' && m.me);
  check(st.me.color === 'black' && st.me.points === 10, 'reconnect with token restores seat, colour and points');
  players[0] = again; Object.assign(black, { ws: again.ws, send: again.send, wait: again.wait, msgs: again.msgs });
  Object.defineProperty(black, 'last', { get: () => again.last });
}

s = await playRound(white, [idx(0, 10), idx(0, 11), idx(0, 12)], [4, 3, 3], [1, 1, 1]);
check(s.game.round === 3 && s.game.selector === 'black', 'round 3: back to black');
s = await playRound(black, [idx(6, 3), idx(6, 4), idx(6, 5)], [5, 4, 1], [1, 1, 2]);
check(s.game.board[idx(6, 5)] === 'white', 'white wins (6,5) with 2 vs 1');
check(s.status === 'over' && s.game.winner === 'black', 'black wins with exactly five A7–E7');
check(s.game.winLines[0]?.join() === [0, 1, 2, 3, 4].map((c) => idx(6, c)).join(), 'win line reported');
check(s.game.replay?.length === 3 && s.game.replay[2].bets.black.join() === '5,4,1', 'replay with all bets revealed after game over');

for (const c of [board, p1, p2, black]) try { c.ws.close(); } catch {}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
