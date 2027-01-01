#!/usr/bin/env node
// Stage 0 spike test: proves through the real Workers runtime (wrangler dev / workerd):
//  1. Next.js pages still serve through the custom worker wrapper
//  2. WebSocket upgrade routes to RoomDO
//  3. Two clients both receive broadcasts (notify -> state_changed)
//  4. DO alarm fires server-side and broadcasts
//  5. Hibernation API: tags, attachments, ping/pong, presence on close
// Node >= 22 has a native global WebSocket
const BASE = process.env.SPIKE_BASE ?? "http://127.0.0.1:8787";
const ROOM = "spike-" + Math.random().toString(36).slice(2, 8);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` -- ${detail}` : ""}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitForEvent(socket, predicate, timeoutMs = 8000, label = "event") {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeEventListener("message", onMsg);
      reject(new Error(`timeout waiting for ${label}`));
    }, timeoutMs);
    const onMsg = (ev) => {
      let data;
      try {
        data = JSON.parse(typeof ev.data === "string" ? ev.data : "");
      } catch {
        return;
      }
      if (predicate(data)) {
        clearTimeout(timer);
        socket.removeEventListener("message", onMsg);
        resolve(data);
      }
    };
    socket.addEventListener("message", onMsg);
  });
}

function connect(user) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE.replace("http", "ws")}/api/room-ws?room=${ROOM}&user=${user}&op=connect`);
    const messages = [];
    ws.addEventListener("message", (ev) => {
      try {
        messages.push(JSON.parse(ev.data));
      } catch {}
    });
    ws.addEventListener("open", () => {
      // Client-driven handshake: the DO greets from webSocketMessage
      // (sends during fetch() race the 101 handshake and get dropped).
      ws.send(JSON.stringify({ type: "init", user }));
      resolve({ ws, messages });
    });
    ws.addEventListener("error", (e) => reject(new Error(`ws error for ${user}: ${e.message ?? e}`)));
  });
}

async function main() {
  // 1. Next.js served through the wrapper
  const page = await fetch(BASE + "/");
  const html = await page.text();
  check("next page through wrapper", page.status === 200 && html.includes("<html"), `status=${page.status}`);

  // 2+3. two clients, hello + presence + broadcast
  const alice = await connect("alice");
  const bob = await connect("bob");

  const aliceHello =
    alice.messages.find((m) => m.type === "hello" && m.user === "alice") ??
    (await waitForEvent(alice.ws, (m) => m.type === "hello" && m.user === "alice", 5000, "alice hello").catch(() => null));
  check("alice hello from RoomDO", !!aliceHello && aliceHello.room === ROOM);

  const bobHello =
    bob.messages.find((m) => m.type === "hello" && m.user === "bob") ??
    (await waitForEvent(bob.ws, (m) => m.type === "hello" && m.user === "bob", 5000, "bob hello").catch(() => null));
  check("bob hello with 2 clients", !!bobHello && bobHello.clients === 2, `clients=${bobHello?.clients}`);

  const joinSeen = await waitForEvent(
    alice.ws,
    (m) => m.type === "presence" && m.event === "join" && m.user === "bob",
    5000,
    "presence join"
  ).catch(() => null);
  check("alice sees bob presence join", !!joinSeen);

  const rev = Math.floor(Math.random() * 1000) + 1;
  // Arm listeners BEFORE triggering: the DO broadcasts before the POST returns.
  const aliceChangedP = waitForEvent(alice.ws, (m) => m.type === "state_changed" && m.rev === rev, 5000, "alice state_changed");
  const bobChangedP = waitForEvent(bob.ws, (m) => m.type === "state_changed" && m.rev === rev, 5000, "bob state_changed");
  const notifyRes = await fetch(`${BASE}/api/room-ws?room=${ROOM}&op=notify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rev }),
  });
  check("notify route accepted", notifyRes.status === 200);

  const [aliceChanged, bobChanged] = await Promise.all([aliceChangedP, bobChangedP]).catch(() => [null, null]);
  check("broadcast reaches both clients", !!aliceChanged && !!bobChanged);

  // 4. server-side alarm
  const alarmAt = Date.now();
  const alarmMsgP = waitForEvent(alice.ws, (m) => m.type === "alarm", 8000, "alarm");
  const alarmRes = await fetch(`${BASE}/api/room-ws?room=${ROOM}&op=alarm-test`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ alarmMs: 1200 }),
  });
  check("alarm-test accepted", alarmRes.status === 200, await alarmRes.text());

  const alarmMsg = await alarmMsgP.catch(() => null);
  check("DO alarm fired and broadcast", !!alarmMsg, alarmMsg ? `fired ${alarmMsg.ts - alarmAt}ms after set` : "no alarm event");

  // 5. ping/pong (hibernation message handler)
  alice.ws.send(JSON.stringify({ type: "ping" }));
  const pong = await waitForEvent(alice.ws, (m) => m.type === "pong", 5000, "pong").catch(() => null);
  check("webSocketMessage ping/pong", !!pong);

  // 6. close -> presence leave broadcast
  bob.ws.close(1000, "bye");
  const leave = await waitForEvent(alice.ws, (m) => m.type === "presence" && m.event === "leave" && m.user === "bob", 5000, "presence leave").catch(() => null);
  check("alice sees bob leave", !!leave);

  alice.ws.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error("SPIKE ERROR:", err.message);
  process.exit(2);
});
