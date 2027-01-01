// One Durable Object per debate room.
// - Hibernatable WebSockets (acceptWebSocket + tags + attachments)
// - Client-driven handshake: client sends {"type":"init"} after open;
//   the DO replies hello + broadcasts presence from webSocketMessage.
//   (Never send during fetch(): the send races the 101 handshake in workerd
//   and can drop the message or corrupt the socket. webSocketOpen does not
//   fire in this runtime, so webSocketMessage is the reliable hook.)
// - notify({rev, alarmAt}) -> optional alarm set + broadcast to every client
// - alarm() -> authoritative server-side turn-timer enforcement (D1 CAS)
import { DurableObject } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { enforceTurnTimeout } from "../lib/debate";

interface Presence {
  user: string;
  joinedAt: number;
}

interface RoomEnv {
  DB: unknown; // D1Database (loose typing: this file is excluded from Next's tsc)
  [key: string]: unknown;
}

export class RoomDO extends DurableObject {
  declare env: RoomEnv;

  constructor(ctx: unknown, env: RoomEnv) {
    super(ctx as never, env as never);
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.endsWith("/connect")) return this.handleConnect(request, url);
    if (url.pathname.endsWith("/notify")) return this.handleNotify(request);
    if (url.pathname.endsWith("/alarm-test")) return this.handleAlarmTest(request);

    return new Response("not found", { status: 404 });
  }

  private handleConnect(request: Request, url: URL): Response {
    const upgrade = (request.headers.get("Upgrade") ?? "").toLowerCase();
    if (upgrade !== "websocket") {
      return new Response("expected websocket upgrade", { status: 426 });
    }

    const user = url.searchParams.get("user") ?? "anon";

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [user]);
    (pair[1] as unknown as { serializeAttachment: (a: Presence) => void }).serializeAttachment({
      user,
      joinedAt: Date.now(),
    });

    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private async handleNotify(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => ({}))) as {
      rev?: number;
      alarmAt?: number;
    };
    if (body.alarmAt) await this.ctx.storage.setAlarm(body.alarmAt);
    this.broadcast({ type: "state_changed", rev: body.rev ?? 0 });
    return Response.json({ ok: true });
  }

  private async handleAlarmTest(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => ({}))) as { alarmMs?: number };
    const delay = Math.max(10, Math.min(body.alarmMs ?? 1000, 30_000));
    await this.ctx.storage.setAlarm(Date.now() + delay);
    return Response.json({ ok: true, alarmAt: Date.now() + delay });
  }

  // Fires even if every client is offline -- the authoritative turn-timer
  // enforcer. Reads/writes the room via D1 with compare-and-set.
  async alarm(): Promise<void> {
    const roomId = this.ctx.id.name ?? "unknown";
    try {
      const db = drizzle(this.env.DB as Parameters<typeof drizzle>[0]);
      const result = await enforceTurnTimeout(db, roomId, undefined);
      this.broadcast({
        type: "state_changed",
        rev: result.rev ?? 0,
        kind: result.changed ? "turn_timeout" : "alarm_noop",
        finished: result.finished ?? false,
      });
    } catch (e) {
      console.error("RoomDO alarm enforcement failed:", e);
      // Next sync poll will piggyback the same enforcement -- belt and braces.
    }
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== "string") return;
    let data: { type?: string };
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }

    if (data.type === "init") {
      const att = (ws as unknown as { deserializeAttachment?: () => Presence }).deserializeAttachment?.();
      const user = att?.user ?? this.ctx.getTags(ws)[0] ?? "unknown";
      ws.send(
        JSON.stringify({
          type: "hello",
          room: this.ctx.id.name ?? "unknown",
          user,
          clients: this.ctx.getWebSockets().length,
          ts: Date.now(),
        })
      );
      this.broadcast({ type: "presence", event: "join", user }, user);
      return;
    }

    if (data.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
    }
  }

  webSocketClose(ws: WebSocket): void {
    const att = (ws as unknown as { deserializeAttachment?: () => Presence }).deserializeAttachment?.();
    this.broadcast({ type: "presence", event: "leave", user: att?.user ?? "unknown" });
  }

  private broadcast(payload: Record<string, unknown>, excludeUser?: string): void {
    const msg = JSON.stringify({ ...payload, ts: Date.now() });
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeUser && this.ctx.getTags(ws).includes(excludeUser)) continue;
      try {
        ws.send(msg);
      } catch {
        // socket already dead; hibernation cleanup will handle it
      }
    }
  }
}
