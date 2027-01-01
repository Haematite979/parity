#!/usr/bin/env node
// Stage 2 test: live turns, timers, timeouts, forfeit, moderation, rate limit,
// WebSocket push. Runs under `wrangler dev` (port 8787) for full workerd fidelity.
const BASE = process.env.STAGE2_BASE ?? "http://localhost:8787";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` -- ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function jar() {
  const cookies = new Map();
  return {
    async fetch(path, init = {}) {
      const headers = new Headers(init.headers ?? {});
      headers.set("origin", BASE); // better-auth CSRF check
      if (cookies.size) headers.set("cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
      const res = await fetch(BASE + path, { ...init, headers });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
      return res;
    },
  };
}

const post = (j, path, body) =>
  j.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

async function waitFor(fn, timeoutMs, label, interval = 500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(interval);
  }
  throw new Error(`timeout waiting for ${label}`);
}

function openWs(username, roomId) {
  return new Promise((resolve, reject) => {
    const proto = BASE.replace("http", "ws");
    const ws = new WebSocket(`${proto}/api/room-ws?room=${roomId}&user=${username}&op=connect`);
    const messages = [];
    ws.addEventListener("message", (ev) => {
      try {
        messages.push(JSON.parse(ev.data));
      } catch {}
    });
    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ type: "init" }));
      resolve({ ws, messages });
    });
    ws.addEventListener("error", () => reject(new Error("ws error")));
  });
}

const run = async () => {
  const stamp = Date.now().toString(36);
  const alice = jar();
  const bob = jar();
  const cara = jar();

  for (const [j, name] of [[alice, "alice"], [bob, "bob"], [cara, "cara"]]) {
    const res = await post(j, "/api/auth/sign-up/email", {
      email: `${name}-${stamp}@test.dev`, password: "hunter2hunter2", name, username: `${name}${stamp}`,
    });
    if (!res.ok) throw new Error(`signup ${name} failed: ${res.status}`);
  }

  const makeRoom = async (rounds, turnSeconds) => {
    const res = await post(alice, "/api/rooms", {
      topic: "Stage 2 flow test", side: "for", rounds, turnSeconds, charLimit: 200,
    });
    const { code } = await res.json();
    await post(bob, "/api/rooms/join", { code, role: "against" });
    await post(cara, "/api/rooms/join", { code, role: "spectator" });
    return code;
  };

  // helper to ready-up both (roomId from sync)
  const roomInfo = async (j, code) => {
    const sync = await (await j.fetch(`/api/rooms/${code}/sync?rev=0`)).json();
    return sync;
  };
  const startRoom = async (code) => {
    const first = await roomInfo(alice, code);
    await post(alice, "/api/rooms/ready", { roomId: first.room.id });
    const second = await post(bob, "/api/rooms/ready", { roomId: first.room.id });
    const data = await second.json();
    return { starterSide: data.starterSide, roomId: first.room.id };
  };

  // ================= Room A: normal flow =================
  const codeA = await makeRoom(2, 30);
  const { starterSide } = await startRoom(codeA);
  const otherSide = starterSide === "for" ? "against" : "for";
  check("room A started", !!starterSide, `starter=${starterSide}`);

  const starterJar = starterSide === "for" ? alice : bob;
  const otherJar = otherSide === "for" ? alice : bob;

  // wrong side cannot submit
  const wrong = await post(otherJar, `/api/rooms/${codeA}/turns`, { content: "hi" });
  check("wrong side rejected", wrong.status === 403, `status=${wrong.status}`);

  // spectator cannot submit
  const spec = await post(cara, `/api/rooms/${codeA}/turns`, { content: "hi" });
  check("spectator rejected", spec.status === 403, `status=${spec.status}`);

  // over char limit
  const long = await post(starterJar, `/api/rooms/${codeA}/turns`, { content: "a".repeat(201) });
  check("char limit enforced", long.status === 400, `status=${long.status}`);

  // moderation (mock provider flags the marker)
  const mod = await post(starterJar, `/api/rooms/${codeA}/turns`, { content: "MODERATE-ME please" });
  check("moderation rejects flagged turn", mod.status === 422, `status=${mod.status}`);

  // valid turn 1
  const t1res = await post(starterJar, `/api/rooms/${codeA}/turns`, {
    content: `Opening argument by ${starterSide}, ${stamp}.`,
  });
  const t1 = await t1res.json();
  check("turn 1 accepted", t1res.status === 201 && t1.turn?.phase === "opening" && t1.turn?.side === starterSide, `status=${t1res.status}`);
  check("room advanced to turn 2", t1.room?.currentTurn === 2 && t1.room?.activeSide === otherSide, JSON.stringify({ ct: t1.room?.currentTurn, side: t1.room?.activeSide }));
  check("deadline reset for turn 2", typeof t1.room?.turnDeadlineAt === "number" && t1.room.turnDeadlineAt > Date.now());

  // rate limit: same user resubmits within 2s (even though it's not their turn, the limiter fires first)
  const spam = await post(starterJar, `/api/rooms/${codeA}/turns`, { content: "spam" });
  check("submit rate limit (1 per 2s)", spam.status === 429, `status=${spam.status}`);

  // turn 2 (rounds=2 -> turns 1-2 are opening, 3-4 closing; no rebuttal rounds)
  await sleep(2100);
  const t2res = await post(otherJar, `/api/rooms/${codeA}/turns`, {
    content: `Second opening statement, ${stamp}.`,
  });
  const t2 = await t2res.json();
  check("turn 2 accepted (opening pair)", t2res.status === 201 && t2.turn?.phase === "opening" && t2.turn?.round === 1, `phase=${t2.turn?.phase}`);

  // timeout of turn 3 via dev hook + DO alarm
  await sleep(2100);
  const beforeExp = await roomInfo(alice, codeA);
  const exp = await post(alice, "/api/dev/expire", { code: codeA });
  check("dev expire hook enabled", exp.status === 200, `status=${exp.status}`);
  const afterExp = await waitFor(async () => {
    const s = await roomInfo(alice, codeA);
    return s.room.currentTurn === beforeExp.room.currentTurn + 1 ? s : null;
  }, 10000, "timeout advance");
  const timedOutTurn = afterExp.turns.find((t) => t.turnNumber === beforeExp.room.currentTurn);
  check(
    "expired turn recorded as timed out",
    timedOutTurn?.timedOut === true && timedOutTurn?.content === null,
    `turn=${beforeExp.room.currentTurn}`
  );
  check("streak advanced, debate still active", afterExp.room.status === "active", `status=${afterExp.room.status}`);

  // late submit after expiry: the player whose turn expired is the starter
  // (enforcement already advanced to the other side's turn).
  await sleep(2100);
  const late = await post(starterJar, `/api/rooms/${codeA}/turns`, { content: "too late" });
  check("late submit rejected", late.status === 403 || late.status === 409, `status=${late.status}`);

  // finish the debate normally: submit remaining turns
  const total = 4;
  let cur = await roomInfo(alice, codeA);
  for (let t = cur.room.currentTurn; t <= total; t++) {
    const side = cur.room.activeSide;
    const j = side === "for" ? alice : bob;
    await sleep(2100);
    const r = await post(j, `/api/rooms/${codeA}/turns`, { content: `Turn ${t} by ${side}, ${stamp}.` });
    if (r.status !== 201) { check(`turn ${t} accepted`, false, `status=${r.status}`); break; }
    cur = await roomInfo(alice, codeA);
  }
  check(
    "debate finished normally",
    cur.room.status === "finished" && cur.room.turnDeadlineAt === null,
    `status=${cur.room.status}`
  );
  const specTurns = (await roomInfo(cara, codeA)).turns;
  check(
    "spectator sees full transcript",
    specTurns.length === total && specTurns.every((t) => t.timedOut || t.content),
    `turns=${specTurns.length}`
  );

  const afterFinish = await post(starterJar, `/api/rooms/${codeA}/turns`, { content: "nothing" });
  check("submit after finish rejected", afterFinish.status === 409, `status=${afterFinish.status}`);

  // ================= Room B: forfeit after 2 consecutive timeouts =================
  const codeB = await makeRoom(2, 30);
  const b = await startRoom(codeB);
  const bStarter = b.starterSide;
  const bStarterJar = bStarter === "for" ? alice : bob;
  const bOther = bStarter === "for" ? "against" : "for";

  // turn 1 submitted by starter
  await post(bStarterJar, `/api/rooms/${codeB}/turns`, { content: "I will show up. Every time." });

  // turn 2 expires (streak other = 1)
  await post(alice, "/api/dev/expire", { code: codeB });
  await waitFor(async () => {
    const s = await roomInfo(alice, codeB);
    return s.room.currentTurn === 3 ? s : null;
  }, 10000, "turn 2 timeout");

  // turn 3 submitted by starter
  await sleep(2100);
  await post(bStarterJar, `/api/rooms/${codeB}/turns`, { content: "Still here. Where are you?" });

  // turn 4 expires -> streak other = 2 -> forfeit, winner = starter
  await post(alice, "/api/dev/expire", { code: codeB });
  const finalB = await waitFor(async () => {
    const s = await roomInfo(alice, codeB);
    return s.room.status === "finished" ? s : null;
  }, 10000, "forfeit finish");
  check(
    "two consecutive timeouts = forfeit",
    finalB.room.winnerSide === bStarter,
    `winner=${finalB.room.winnerSide} starter=${bStarter}`
  );

  // ================= WebSocket push =================
  const codeC = await makeRoom(2, 60);
  const c = await startRoom(codeC);
  const cInfo = await roomInfo(alice, codeC);
  const wsA = await openWs(`alice${stamp}`, cInfo.room.id);
  const wsB = await openWs(`bob${stamp}`, cInfo.room.id);
  const seenA = wsA.messages.find((m) => m.type === "hello");
  check("WS handshake in wrangler dev", !!seenA, `hello=${!!seenA}`);

  const pushA = new Promise((res) => {
    const h = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === "state_changed") { wsA.ws.removeEventListener("message", h); res(m); }
    };
    wsA.ws.addEventListener("message", h);
  });
  const pushB = new Promise((res) => {
    const h = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === "state_changed") { wsB.ws.removeEventListener("message", h); res(m); }
    };
    wsB.ws.addEventListener("message", h);
  });

  const starterSideC = c.starterSide;
  const starterJarC = starterSideC === "for" ? alice : bob;
  await sleep(300); // arm listeners
  await post(starterJarC, `/api/rooms/${codeC}/turns`, { content: "Realtime push test." });
  const [pa, pb] = await Promise.all([pushA, pushB]).catch(() => [null, null]);
  check("WS push reaches both clients", !!pa && !!pb, `a=${!!pa} b=${!!pb}`);

  wsA.ws.close();
  wsB.ws.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
};

run().catch((e) => {
  console.error("STAGE2 ERROR:", e);
  process.exit(2);
});
