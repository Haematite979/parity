#!/usr/bin/env node
// Stage 5 test: results data completeness, rematch, reports, rate limits.
// Runs under `wrangler dev` (port 8787), LLM_PROVIDER=mock.
const BASE = process.env.STAGE5_BASE ?? "http://localhost:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      headers.set("origin", BASE);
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
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await fn();
    if (last) return last;
    await sleep(interval);
  }
  throw new Error(`timeout waiting for ${label} (last=${JSON.stringify(last)?.slice(0, 160)})`);
}

const run = async () => {
  const stamp = Date.now().toString(36);
  const alice = jar();
  const bob = jar();
  const cara = jar();
  const dave = jar();

  for (const [j, name] of [[alice, "alice"], [bob, "bob"], [cara, "cara"], [dave, "dave"]]) {
    const res = await post(j, "/api/auth/sign-up/email", {
      email: `${name}-${stamp}@test.dev`, password: "hunter2hunter2", name, username: `${name}${stamp}`,
    });
    if (!res.ok) throw new Error(`signup ${name}: ${res.status}`);
  }

  // ===== Full debate to a finished state =====
  const cr = await post(alice, "/api/rooms", {
    topic: "Stage 5 finale flow", side: "for", rounds: 1, turnSeconds: 300, charLimit: 900,
  });
  const { code } = await cr.json();
  await post(bob, "/api/rooms/join", { code, role: "against" });
  await post(cara, "/api/rooms/join", { code, role: "spectator" });
  const s0 = await (await alice.fetch(`/api/rooms/${code}/sync?rev=0`)).json();
  await post(alice, "/api/rooms/ready", { roomId: s0.room.id });
  const started = await (await post(bob, "/api/rooms/ready", { roomId: s0.room.id })).json();
  const starter = started.starterSide;
  const jarFor = (s) => (s === "for" ? alice : bob);

  const t1 = await post(jarFor(starter), `/api/rooms/${code}/turns`, {
    content: `[[claim: The Pacific Ocean fact-true covers about one third of Earth's surface.]] [[fallacy: Ad hominem|minor]]`,
  });
  check("turn 1 accepted", t1.status === 201, `status=${t1.status}`);
  const turn1Id = (await t1.json()).turn.id;
  await sleep(2100);
  const other = starter === "for" ? "against" : "for";
  const t2 = await post(jarFor(other), `/api/rooms/${code}/turns`, {
    content: `Closing thought: facts still matter, [[claim: Earth fact-true orbits the Sun in 365 days.]]`,
  });
  check("turn 2 accepted (debate finished)", t2.status === 201, `status=${t2.status}`);

  const fin = await waitFor(async () => {
    const s = await syncOf(alice, code);
    if (s.room.status === "finished" && s.scores.find((x) => x.kind === "final")) return s;
    return null;
  }, 90000, "final scores");
  const finFor = fin.scores.find((x) => x.kind === "final" && x.side === "for");
  const finAgainst = fin.scores.find((x) => x.kind === "final" && x.side === "against");
  check(
    "results data: totals for both sides",
    finFor?.total != null && finAgainst?.total != null && finFor.total !== finAgainst.total,
    `for=${finFor?.total} against=${finAgainst?.total}`
  );
  check(
    "results data: winner stored",
    fin.room.winnerSide === (finFor.total > finAgainst.total ? "for" : "against"),
    `winner=${fin.room.winnerSide}`
  );
  const r1notes = fin.scores.filter((x) => x.kind === "round").map((x) => {
    try { return JSON.parse(x.breakdownJson ?? "{}").notes ?? ""; } catch { return ""; }
  });
  check("results data: judge notes present", r1notes.every((n) => n.length > 0), `rows=${r1notes.length}`);
  const claimsDone = fin.claims.filter((c) => c.status === "done");
  check("results data: claims settled", claimsDone.length === 2, `claims=${claimsDone.length}`);
  const fallaciesT1 = fin.turns.find((t) => t.id === turn1Id)?.fallacies ?? [];
  check("results data: fallacy recorded", fallaciesT1.length === 1, JSON.stringify(fallaciesT1.map((f) => f.name)));

  // ===== Reports =====
  const rep = await post(cara, "/api/reports", { code, turnId: turn1Id, reason: "harassment", details: "test report" });
  check("spectator can report a turn", rep.status === 201, `status=${rep.status}`);
  const repBad = await post(cara, "/api/reports", { code, reason: "nonsense-reason" });
  check("invalid reason rejected", repBad.status === 400, `status=${repBad.status}`);
  const mallory = jar();
  const su = await post(mallory, "/api/auth/sign-up/email", {
    email: `mallory-${stamp}@test.dev`, password: "hunter2hunter2", name: "mallory", username: `mallory${stamp}`,
  });
  check("mallory signup", su.ok || su.status === 429, `status=${su.status}`);
  const repOut = await post(mallory, "/api/reports", { code, reason: "spam" });
  check("non-member cannot report", [401, 403].includes(repOut.status), `status=${repOut.status}`);

  // rate limit: cara has used 1 of 5 -> 4 more succeed, 6th is 429
  for (let i = 0; i < 4; i++) {
    await post(cara, "/api/reports", { code, reason: "other", details: `bulk ${i}` });
  }
  const rep6 = await post(cara, "/api/reports", { code, reason: "other" });
  check("report rate limit (5/hour)", rep6.status === 429, `status=${rep6.status}`);

  // ===== Rematch =====
  const rm = await post(jarFor(starter), `/api/rooms/${code}/rematch`);
  check("rematch created", rm.status === 201, `status=${rm.status}`);
  const rmData = await rm.json();
  const sRm = await (await alice.fetch(`/api/rooms/${rmData.code}/sync?rev=0`)).json();
  check(
    "rematch: same settings, debaters seated on original sides, lobby state",
    sRm.room.topic === "Stage 5 finale flow" && sRm.room.rounds === 1 &&
      sRm.room.status === "lobby" && sRm.members.length === 2 &&
      sRm.me.role === "for" && sRm.room.code !== code,
    `code=${rmData.code} members=${sRm.members.length} aliceRole=${sRm.me.role}`
  );
  const rmOther = other === "for" ? alice : bob;
  const sRm2 = await (await rmOther.fetch(`/api/rooms/${rmData.code}/sync?rev=0`)).json();
  check("rematch: opponent seated on original side", sRm2.me.role === other, `role=${sRm2.me.role}`);

  // rematch lobby plays: both ready -> started (fresh coin toss)
  await post(alice, "/api/rooms/ready", { roomId: sRm.room.id });
  const rmStart = await post(rmOther, "/api/rooms/ready", { roomId: sRm.room.id });
  check("rematch plays normally", (await rmStart.json()).started === true, `status=${rmStart.status}`);

  // spectator cannot rematch
  const rmSpec = await post(cara, `/api/rooms/${code}/rematch`);
  check("spectator cannot rematch", rmSpec.status === 403, `status=${rmSpec.status}`);

  // ===== Room creation rate limit (fresh user, 10/hour) =====
  for (let i = 0; i < 10; i++) {
    const r = await post(dave, "/api/rooms", {
      topic: `Limit probe ${i} with enough characters`, side: "for", rounds: 1, turnSeconds: 60, charLimit: 200,
    });
    if (i === 9) check("10th room created (limit boundary)", r.status === 201, `status=${r.status}`);
  }
  const over = await post(dave, "/api/rooms", {
    topic: "One room too many for this hour", side: "for", rounds: 1, turnSeconds: 60, charLimit: 200,
  });
  check("room creation limit (10/hour)", over.status === 429, `status=${over.status}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
};

// helper hoisted
async function syncOf(j, code) {
  return await (await j.fetch(`/api/rooms/${code}/sync?rev=0`)).json();
}

run().catch((e) => {
  console.error("STAGE5 ERROR:", e);
  process.exit(2);
});
