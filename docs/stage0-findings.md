# Stage 0 spike — findings (proven under wrangler dev / workerd)

Test: `node scripts/ws-spike.mjs` → 10/10 checks, 3 consecutive runs.

## Proven
- Custom worker wrapper (`worker-wrapper.ts`) routes `/api/room-ws/*` to RoomDO,
  everything else to the OpenNext Next.js handler (page 200 through the wrapper).
- One DO per room (`idFromName(roomId)`), WebSocket upgrade → 101.
- Client-driven handshake: client sends `{"type":"init"}` after open; DO greets
  (`hello` with client count) + broadcasts presence join from `webSocketMessage`.
- Broadcasts reach all connected clients (`notify` → `state_changed`).
- Presence via hibernation API: tags (userId), `serializeAttachment`, close → leave broadcast.
- **Server-side alarms work**: `this.ctx.storage.setAlarm()` fires and broadcasts
  even though it was set from a fetch handler — the turn-timer enforcer is viable.
- `webSocketMessage` ping/pong keepalive works.

## Gotchas that cost debugging time (do not regress)
1. OpenNext output directory is **`.open-next/`** (dotted) → `wrangler.jsonc` assets
   dir and the wrapper import must use `./.open-next/worker.js`.
2. **`cacheComponents: true` hangs workerd** (OpenNext: "not fully supported";
   setTimeout implementation warning) → disabled in `next.config.ts`. Don't re-enable.
3. **Never send on a socket inside `fetch()`/`handleConnect`** — the send races the
   101 handshake: message dropped (sometimes) or socket corrupted (alice errored,
   `getWebSockets()` lost her). All sends happen from `webSocketMessage` handlers.
4. **`webSocketOpen` does not fire** in workerd 1.20261217 → client-driven `init`
   handshake is the reliable greeting hook (also gives reconnect re-hello for free).
5. Alarms live on `this.ctx.storage.setAlarm`, NOT `this.ctx.setAlarm` (TypeError otherwise).
6. `next build` (tsc) would choke on the wrapper's `cloudflare:workers` imports →
   `worker-wrapper.ts`, `worker/` are excluded from `app/tsconfig.json`.
7. Background `wrangler dev` + `| head` in the same command swallows logs — run plain.

## Env facts
- Next 16.5.3, React 19.3.1, Tailwind 4.3.3, wrangler 4.177.0, @opennextjs/cloudflare 1.21.2.
- npm install-scripts sandbox: esbuild/workerd needed `npm install-scripts approve` + rebuild.
- Next 16 has breaking changes → read `app/node_modules/next/dist/docs/` before writing
  Next-specific code (AGENTS.md requirement).
- wrangler dev serves DO + D1 + ASSETS locally; hot-reloads on wrapper/DO edits.
