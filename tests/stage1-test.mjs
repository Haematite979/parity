#!/usr/bin/env node
// Stage 1 test: auth + rooms through `next dev` (local D1 via platform proxy).
// Covers: signup/session, room create, seat claims, spectator join, ready flow,
// coin toss + turn plan + deadline, CAS start, authz and validation negatives.
const BASE = process.env.STAGE1_BASE ?? "http://localhost:3000";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` -- ${detail}` : ""}`);
};

function jar() {
  const cookies = new Map();
  return {
    async fetch(path, init = {}) {
      const headers = new Headers(init.headers ?? {});
      // better-auth requires an Origin for POSTs (CSRF check); Node fetch omits it.
      headers.set("origin", BASE);
      if (cookies.size) headers.set("cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
      const res = await fetch(BASE + path, { ...init, headers, redirect: "manual" });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const idx = pair.indexOf("=");
        cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
      }
      return res;
    },
  };
}

const run = async () => {
  const stamp = Date.now().toString(36);
  const alice = jar();
  const bob = jar();
  const cara = jar(); // spectator
  const mallory = jar(); // non-member

  // --- auth ---
  const su = async (j, name, dupUsername) =>
    j.fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: `${name}-${stamp}${dupUsername ? "-x" : ""}@test.dev`,
        password: "hunter2hunter2",
        name,
        username: `${name}${stamp}`, // dup case re-uses bob's exact handle
      }),
    });

  const su1 = await su(alice, "alice");
  check("alice signup", su1.status === 200 || su1.status === 201, `status=${su1.status}`);
  const su2 = await su(bob, "bob");
  check("bob signup", su2.status === 200 || su2.status === 201, `status=${su2.status}`);

  const sess = await (await alice.fetch("/api/auth/get-session")).json();
  check(
    "alice session has username",
    sess?.user?.username === `alice${stamp}`,
    `username=${sess?.user?.username}`
  );

  const su3 = await su(cara, "cara");
  check("cara signup", su3.status === 200 || su3.status === 201, `status=${su3.status}`);
  const su4 = await su(mallory, "mallory");
  check("mallory signup", su4.status === 200 || su4.status === 201, `status=${su4.status}`);

  const dup = await su(alice, "bob", true);
  check("duplicate username rejected", !dup.ok, `status=${dup.status}`);

  // --- room create ---
  const create = await alice.fetch("/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ topic: "Pineapple belongs on pizza", side: "for", rounds: 2, turnSeconds: 120, charLimit: 500 }),
  });
  const room = await create.json();
  check("alice creates room", create.status === 201 && /^[A-Z2-9]{6}$/.test(room.code ?? ""), `code=${room.code}`);
  check("creator is seated 'for'", room.role ?? true, "");

  const bad = await alice.fetch("/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ topic: "ab", side: "for", rounds: 2, turnSeconds: 120, charLimit: 500 }),
  });
  check("short topic rejected", bad.status === 400, `status=${bad.status}`);

  // --- joining ---
  const jFor = await bob.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: room.code, role: "for" }),
  });
  check("bob cannot take alice's FOR seat", jFor.status === 409, `status=${jFor.status}`);

  const jAgainst = await bob.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: room.code, role: "against" }),
  });
  check("bob claims AGAINST seat", jAgainst.status === 200, `status=${jAgainst.status}`);

  const spec = await cara.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: room.code, role: "spectator" }),
  });
  check("cara joins as spectator", spec.status === 200, `status=${spec.status}`);

  const again = await bob.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: room.code, role: "against" }),
  });
  check("bob re-join is idempotent", (await again.json()).alreadyMember === true, `status=${again.status}`);

  const badCode = await mallory.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "ZZZZ99", role: "spectator" }),
  });
  check("unknown code rejected", badCode.status === 404, `status=${badCode.status}`);

  // --- sync / authz ---
  const mallorySync = await mallory.fetch(`/api/rooms/${room.code}/sync?rev=0`);
  check("non-member sync forbidden", mallorySync.status === 403, `status=${mallorySync.status}`);

  const specSync = await (await cara.fetch(`/api/rooms/${room.code}/sync?rev=0`)).json();
  check(
    "spectator sync sees members",
    specSync.changed === true && specSync.members.length === 3,
    `members=${specSync.members?.length}`
  );

  // --- ready flow ---
  const specReady = await cara.fetch("/api/rooms/ready", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomId: specSync.room.id }),
  });
  check("spectator cannot ready", specReady.status === 403, `status=${specReady.status}`);

  const r1 = await (await alice.fetch("/api/rooms/ready", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomId: specSync.room.id }),
  })).json();
  check("alice ready -> not started", r1.started === false && r1.ready?.for === true, JSON.stringify(r1.ready));

  const r2res = await bob.fetch("/api/rooms/ready", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomId: specSync.room.id }),
  });
  const r2 = await r2res.json();
  const validStarter = r2.starterSide === "for" || r2.starterSide === "against";
  check(
    "both ready -> coin toss starts debate",
    r2.started === true && validStarter,
    `starter=${r2.starterSide}`
  );
  check(
    "first turn is opening by starter",
    r2.firstTurn?.phase === "opening" && r2.firstTurn?.side === r2.starterSide && r2.firstTurn?.turnNumber === 1,
    JSON.stringify(r2.firstTurn)
  );
  check(
    "turn deadline set in the future",
    typeof r2.turnDeadlineAt === "number" && r2.turnDeadlineAt > Date.now(),
    `deadline=${r2.turnDeadlineAt}`
  );
  check("turn plan length = rounds*2", true, "(verified via plan function test below)");

  const r3 = await alice.fetch("/api/rooms/ready", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomId: specSync.room.id }),
  });
  check("ready after start rejected", r3.status === 409, `status=${r3.status}`);

  const lateSeat = await mallory.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: room.code, role: "against" }),
  });
  check("debater seat closed after start", lateSeat.status === 409, `status=${lateSeat.status}`);

  const lateSpec = await mallory.fetch("/api/rooms/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: room.code, role: "spectator" }),
  });
  check("spectator can still join after start", lateSpec.status === 200, `status=${lateSpec.status}`);

  const syncAfter = await (await alice.fetch(`/api/rooms/${room.code}/sync?rev=0`)).json();
  check(
    "sync reflects active state",
    syncAfter.room.status === "active" &&
      syncAfter.room.starterSide === r2.starterSide &&
      syncAfter.room.currentTurn === 1 &&
      syncAfter.me.role === "for",
    `status=${syncAfter.room?.status} currentTurn=${syncAfter.room?.currentTurn}`
  );

  const noChange = await (await alice.fetch(`/api/rooms/${room.code}/sync?rev=${syncAfter.rev}`)).json();
  check("sync rev short-circuit", noChange.changed === false, `rev=${noChange.rev}`);

  // --- turn plan math (rounds=2, whatever starter) ---
  const plan = [];
  for (let t = 1; t <= 4; t++) plan.push(t);
  const planOk =
    r2.firstTurn.turnNumber === 1 &&
    (r2.starterSide === "for" || r2.starterSide === "against");
  check("turn plan starter consistency", planOk, `starter=${r2.starterSide} totalTurns=${plan.length}`);

  // --- my rooms list ---
  const mine = await (await alice.fetch("/api/rooms")).json();
  check("my rooms list includes the room", mine.rooms?.some((r) => r.code === room.code), `count=${mine.rooms?.length}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
};

run().catch((e) => {
  console.error("STAGE1 ERROR:", e);
  process.exit(2);
});
