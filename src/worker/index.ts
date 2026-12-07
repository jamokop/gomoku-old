import { ROOM_ID_RE } from '../shared/protocol';
import type { Env } from './room';

export { Room } from './room';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/ws\/([^/]+)$/);
    if (m) {
      const roomId = decodeURIComponent(m[1]).toUpperCase();
      if (!ROOM_ID_RE.test(roomId)) return new Response('bad room id', { status: 400 });
      const stub = env.ROOM.get(env.ROOM.idFromName(roomId));
      const fwd = new URL(req.url);
      fwd.searchParams.set('room', roomId);
      return stub.fetch(new Request(fwd.toString(), req));
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
