// Timeout test. Needs a server started with a short timer:
//   npx wrangler dev --port 8788 --var TIMER_MS:1500
const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/^http/, 'ws');
const ROOM = 'TMO' + Math.random().toString(36).slice(2, 7).toUpperCase();
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.error('✗', m); } else console.log('✓', m); };
const open = (role) => new Promise((res) => {
  const ws = new WebSocket(`${BASE}/ws/${ROOM}?role=${role}`);
  ws.states = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'state') ws.states.push(m); };
  ws.onopen = () => res(ws);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const board = await open('board');
const a = await open('player');
const b = await open('player');
a.send(JSON.stringify({ t: 'join', name: 'A' }));
b.send(JSON.stringify({ t: 'join', name: 'B' }));
await sleep(300);
board.send(JSON.stringify({ t: 'start' }));
await sleep(300);
check(board.states.at(-1).status === 'playing', 'game started');

// nobody acts: select timeout (~1.5s) then bet timeout (~1.5s)
await sleep(4500);
const s = board.states.at(-1);
const r1 = s.game.rounds[0];
check(!!r1 && r1.cells.join() === '0,1,2', 'select timeout auto-picked A1–C1 (first free from top-left)');
check(r1 && r1.awarded.every((c) => c === 'white'), 'bet timeout bet 1-1-1 for both → ties go to non-selector (white)');
check(s.game.round >= 2 && s.game.selector === 'white', 'game moved on to round 2 with white selecting');

for (const w of [board, a, b]) w.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
