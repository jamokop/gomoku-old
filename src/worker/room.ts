import { DurableObject } from 'cloudflare:workers';
import {
  BET_MS, SELECT_MS, newGame, select, bet, selectTimeout, betTimeout,
  type Color, type GameState,
} from '../shared/rules';
import type { ClientMsg, MyView, PublicGame, Role, ServerMsg, StateMsg } from '../shared/protocol';

interface Seat { name: string; token: string; color: Color | null }

interface RoomState {
  roomId: string;
  seats: Seat[];
  game: GameState | null;
  deadline: number | null;
  status: 'lobby' | 'playing' | 'over';
  expiresAt: number;
}

interface Attachment { role: Role; seat: number | null }

const KEEP_MS = 24 * 60 * 60 * 1000; // keep finished / idle rooms for 24h
const GRACE_MS = 800; // network grace after a visible deadline

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  /** Dev/testing only: override the 90s phase timer (milliseconds). */
  TIMER_MS?: string;
}

/** One Durable Object per room. It is the "dealer": the only place that knows both players' bets. */
export class Room extends DurableObject<Env> {
  private s: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // keep-alive pings are answered without waking the object (free, no duration billed)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get<RoomState>('room')) ?? null;
    });
  }

  private ms(base: number) {
    const o = Number(this.env.TIMER_MS);
    return o > 0 ? o : base;
  }

  private state(roomId: string): RoomState {
    if (!this.s) {
      this.s = { roomId, seats: [], game: null, deadline: null, status: 'lobby', expiresAt: Date.now() + KEEP_MS };
    }
    return this.s;
  }

  private async save() {
    await this.ctx.storage.put('room', this.s);
    const s = this.s!;
    const next = s.status === 'playing' && s.deadline ? s.deadline + GRACE_MS : s.expiresAt;
    await this.ctx.storage.setAlarm(next);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const roomId = url.searchParams.get('room')!;
    const role: Role = url.searchParams.get('role') === 'player' ? 'player' : 'board';
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });

    const s = this.state(roomId);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, seat: null } satisfies Attachment);
    // keep idle rooms alive while someone is looking at them
    if (s.status !== 'playing') s.expiresAt = Date.now() + KEEP_MS;
    await this.save();
    this.sendState(server);
    if (role === 'board') this.broadcast(); // spectator count changed
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------------- messaging ----------------

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.s) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      return this.send(ws, { t: 'error', message: '訊息格式錯誤' });
    }
    const att = ws.deserializeAttachment() as Attachment;
    const err = (message: string) => this.send(ws, { t: 'error', message });

    switch (msg.t) {
      case 'ping':
        return this.send(ws, { t: 'pong' });

      case 'join': {
        if (att.role !== 'player') return err('大螢幕唔可以入座');
        const s = this.s;
        let seat = msg.token ? s.seats.findIndex((x) => x.token === msg.token) : -1;
        if (seat === -1) {
          if (s.status !== 'lobby') return err('遊戲已經開始咗，你可以用大螢幕畫面觀戰');
          if (s.seats.length >= 2) return err('房間已滿（只限兩位玩家）');
          const name = String(msg.name ?? '').trim().slice(0, 12) || `玩家${s.seats.length + 1}`;
          s.seats.push({ name, token: crypto.randomUUID(), color: null });
          seat = s.seats.length - 1;
        }
        // one live socket per seat: close older ones
        for (const other of this.ctx.getWebSockets('player')) {
          const a = other.deserializeAttachment() as Attachment;
          if (other !== ws && a.seat === seat) {
            other.serializeAttachment({ ...a, seat: null });
            try { other.close(4000, '已喺另一部裝置連線'); } catch {}
          }
        }
        ws.serializeAttachment({ ...att, seat });
        this.send(ws, { t: 'joined', token: s.seats[seat].token, seat });
        await this.save();
        return this.broadcast();
      }

      case 'start': {
        const s = this.s;
        if (att.role === 'player' && att.seat === null) return err('未入座');
        if (s.status === 'playing') return err('遊戲進行中');
        if (s.seats.length < 2) return err('要等兩位玩家都入座先可以開始');
        // random colours, black selects first (as in the show, the "senior" player started)
        const blackSeat = crypto.getRandomValues(new Uint8Array(1))[0] % 2;
        s.seats[blackSeat].color = 'black';
        s.seats[1 - blackSeat].color = 'white';
        s.game = newGame('black');
        s.status = 'playing';
        s.deadline = Date.now() + this.ms(SELECT_MS);
        s.expiresAt = Date.now() + KEEP_MS;
        await this.save();
        return this.broadcast();
      }

      case 'select':
      case 'bet': {
        const s = this.s;
        if (att.role !== 'player' || att.seat === null) return err('只有玩家可以操作');
        if (s.status !== 'playing' || !s.game) return err('遊戲未開始');
        const color = s.seats[att.seat].color!;
        const r = msg.t === 'select' ? select(s.game, color, msg.cells) : bet(s.game, color, msg.bets);
        if (!r.ok) return err(r.error);
        this.apply(r.state);
        await this.save();
        return this.broadcast();
      }
    }
  }

  /** Install a new game state and set the phase deadline. */
  private apply(g: GameState) {
    const s = this.s!;
    const phaseChanged = !s.game || s.game.phase !== g.phase || s.game.round !== g.round;
    s.game = g;
    if (g.phase === 'over') {
      s.status = 'over';
      s.deadline = null;
      s.expiresAt = Date.now() + KEEP_MS;
    } else if (phaseChanged) {
      s.deadline = Date.now() + this.ms(g.phase === 'select' ? SELECT_MS : BET_MS);
    }
  }

  async alarm() {
    const s = this.s;
    if (!s) return;
    const now = Date.now();
    if (s.status === 'playing' && s.game && s.deadline && now >= s.deadline) {
      // a timeout always moves the game on (select→bet, bet→next round/over)
      this.apply(s.game.phase === 'select' ? selectTimeout(s.game) : betTimeout(s.game));
      await this.save();
      return this.broadcast();
    }
    if (s.status !== 'playing' && now >= s.expiresAt) {
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.close(4001, '房間已過期'); } catch {}
      }
      this.s = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.save(); // re-arm
  }

  async webSocketClose(ws: WebSocket) {
    ws.serializeAttachment({ ...(ws.deserializeAttachment() as Attachment), seat: null });
    this.broadcast();
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  // ---------------- views ----------------

  private send(ws: WebSocket, m: ServerMsg) {
    try { ws.send(JSON.stringify(m)); } catch {}
  }

  private broadcast() {
    for (const ws of this.ctx.getWebSockets()) this.sendState(ws);
  }

  private sendState(ws: WebSocket) {
    if (!this.s) return;
    const att = ws.deserializeAttachment() as Attachment | null;
    this.send(ws, this.view(att?.role === 'player' ? att.seat : null));
  }

  /** Build the view for one viewer. seat = null → public (big screen / spectator). */
  private view(seat: number | null): StateMsg {
    const s = this.s!;
    const sockets = this.ctx.getWebSockets();
    const connectedSeats = new Set(
      sockets.map((w) => (w.deserializeAttachment() as Attachment | null)?.seat).filter((x) => x !== null && x !== undefined),
    );
    const g = s.game;
    let game: PublicGame | null = null;
    if (g) {
      game = {
        board: g.board,
        round: g.round,
        selector: g.selector,
        phase: g.phase,
        selection: g.selection,
        deadline: s.deadline,
        winner: g.winner,
        winLines: g.winLines,
        rounds: g.history.map(({ round, selector, cells, awarded }) => ({ round, selector, cells, awarded })),
        ...(g.phase === 'over' ? { replay: g.history } : {}),
      };
    }
    let me: MyView | undefined;
    if (seat !== null && s.seats[seat]) {
      const color = s.seats[seat].color;
      me = {
        seat,
        color,
        points: g && color ? g.points[color] : null,
        myBet: g && color ? g.bets[color] : null,
        myRounds: g && color
          ? g.history.map((h) => ({ round: h.round, pointsBefore: h.pointsBefore[color], bets: h.bets[color] }))
          : [],
      };
    }
    return {
      t: 'state',
      serverNow: Date.now(),
      roomId: s.roomId,
      status: s.status,
      players: s.seats.map((x, i) => ({
        seat: i,
        name: x.name,
        color: x.color,
        connected: connectedSeats.has(i),
        hasBet: !!(g && x.color && g.phase === 'bet' && g.bets[x.color]),
      })),
      spectators: this.ctx.getWebSockets('board').length,
      game,
      me,
    };
  }
}
