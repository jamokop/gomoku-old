import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMsg, Role, ServerMsg, StateMsg } from '../shared/protocol';

const tokenKey = (room: string) => `pg:token:${room}`;
const nameKey = 'pg:name';

export const savedName = () => localStorage.getItem(nameKey) ?? '';

export function useRoom(roomId: string, role: Role) {
  const [state, setState] = useState<StateMsg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const [seated, setSeated] = useState(false);
  const offset = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stop = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval>;
    let timer: ReturnType<typeof setTimeout>;

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws/${roomId}?role=${role}`);
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        setOnline(true);
        const token = localStorage.getItem(tokenKey(roomId));
        if (role === 'player' && token) ws.send(JSON.stringify({ t: 'join', name: savedName(), token }));
        ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 30_000);
      };
      ws.onmessage = (e) => {
        if (e.data === 'pong') return;
        const m = JSON.parse(e.data) as ServerMsg;
        if (m.t === 'state') {
          offset.current = m.serverNow - Date.now();
          setState(m);
          setSeated(!!m.me);
        } else if (m.t === 'joined') {
          localStorage.setItem(tokenKey(roomId), m.token);
        } else if (m.t === 'error') {
          setError(m.message);
        }
      };
      ws.onclose = (e) => {
        clearInterval(ping);
        setOnline(false);
        if (stop) return;
        if (e.code === 4000 || e.code === 4001) {
          setClosedFor(e.reason || '連線已關閉');
          return;
        }
        timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
      };
    };
    connect();
    return () => {
      stop = true;
      clearInterval(ping);
      clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [roomId, role]);

  const send = useCallback((m: ClientMsg) => {
    setError(null);
    const ws = wsRef.current;
    if (ws?.readyState === 1) ws.send(JSON.stringify(m));
    else setError('未連上伺服器，重新連線中');
  }, []);

  const join = useCallback(
    (name: string) => {
      localStorage.setItem(nameKey, name);
      send({ t: 'join', name, token: localStorage.getItem(tokenKey(roomId)) ?? undefined });
    },
    [roomId, send],
  );

  return { state, error, setError, online, closedFor, seated, send, join, offset };
}

/** Seconds left until a server deadline, ticking. */
export function useCountdown(deadline: number | null | undefined, offset: { current: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline - (now + offset.current)) / 1000));
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
export function newRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
