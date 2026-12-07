// Plays a short scripted game in ROOM (black wins in round 3) and prints both seat tokens as JSON.
// Usage: node test/bot-game.mjs ROOM [baseUrl]   (a big screen may already be watching the room)
const [ROOM, base = 'http://127.0.0.1:8787'] = process.argv.slice(2);
const BASE = base.replace(/^http/, 'ws');
const idx = (r, c) => r * 13 + c;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = (name) => new Promise((res) => {
  const ws = new WebSocket(`${BASE}/ws/${ROOM}?role=player`);
  const c = { ws, name };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'state') c.last = m; if (m.t === 'joined') c.token = m.token; };
  ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', name })); res(c); };
});
const a = await mk('阿明'); const b = await mk('小慧');
await sleep(400);
a.ws.send(JSON.stringify({ t: 'start' }));
await sleep(500);
const black = a.last.me.color === 'black' ? a : b;
const white = black === a ? b : a;
const s = (c, m) => c.ws.send(JSON.stringify(m));
const rounds = [
  [black, [idx(6, 2), idx(6, 3), idx(6, 4)], [4, 3, 3], [1, 1, 1]],
  [white, [idx(3, 8), idx(4, 8), idx(5, 8)], [1, 1, 1], [2, 2, 6]],
  [black, [idx(6, 5), idx(6, 6), idx(6, 7)], [4, 2, 2], [1, 1, 8]],
  [white, [idx(7, 6), idx(8, 7), idx(9, 8)], [2, 1, 1], [3, 3, 3]],
  [black, [idx(5, 6), idx(4, 7), idx(3, 7)].slice(0, 0).concat([idx(7, 5), idx(8, 5), idx(9, 5)]), [5, 1, 1], [2, 2, 2]],
  [white, [idx(10, 2), idx(10, 3), idx(10, 4)], [1, 1, 1], [3, 3, 3]],
  [black, [idx(6, 0), idx(6, 1), idx(5, 0)].slice(0, 0).concat([idx(4, 1), idx(5, 1), idx(6, 1)]), [1, 1, 12], [1, 1, 1]],
];
for (const [sel, cells, bb, wb] of rounds) {
  s(sel, { t: 'select', cells }); await sleep(900);
  s(black, { t: 'bet', bets: bb }); await sleep(500);
  s(white, { t: 'bet', bets: wb }); await sleep(1300);
  if (black.last.status === 'over') break;
}
console.log(JSON.stringify({ status: black.last.status, winner: black.last.game.winner, black: black.token, white: white.token, rounds: black.last.game.rounds.length }));
a.ws.close(); b.ws.close();
