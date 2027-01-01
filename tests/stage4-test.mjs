#!/usr/bin/env node
// Stage 4 test: fallacy detection, per-round judge, deterministic final
// aggregation (facts formula + logic averages + fallacy deductions), live
// facts scores, draw handling, judge-failure resilience.
// Runs under `wrangler dev` (port 8787) with LLM_PROVIDER=mock.
const BASE = process.env.STAGE4_BASE ?? "http://localhost:8787";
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

// Mirror of the server-side formula (for assertions)
function factsFormula(claims) {
  let score = 50;
  for (const c of claims) {
    if (!c.checkable || c.status !== "done" || !c.verdict) continue;
    if (c.duplicateOf) continue;
    const rel = c.relevance ?? 0.5;
    if (rel < 0.2) continue;
    if (c.verdict === "false") score -= 8 * rel;
    else if (c.verdict === "misleading") score -= 4 * rel;
    else if (c.verdict === "unverifiable") score -= 1 * rel;
    else if (c.verdict === "true") score += 1 * rel;
  }
  return Math.round(Math.min(50, Math.max(0, score)) * 2) / 2;
}
const fallacyScore = (items) => Math.min(10, Math.max(0, 10 - items.reduce((a, f) => a + (f.severity === "major" ? 4 : 2), 0)));

const run = async () => {
  const stamp = Date.now().toString(36);
  const alice = jar();
  const bob = jar();
  for (const [j, name] of [[alice, "alice"], [bob, "bob"]]) {
    const res = await post(j, "/api/auth/sign-up/email", {
      email: `${name}-${stamp}@test.dev`, password: "hunter2hunter2", name, username: `${name}${stamp}`,
    });
    if (!res.ok) throw new Error(`signup ${name}: ${res.status}`);
  }

  const makeRoom = async (rounds, topic) => {
    const cr = await post(alice, "/api/rooms", {
      topic, side: "for", rounds, turnSeconds: 300, charLimit: 900,
    });
    const { code } = await cr.json();
    await post(bob, "/api/rooms/join", { code, role: "against" });
    const s0 = await (await alice.fetch(`/api/rooms/${code}/sync?rev=0`)).json();
    await post(alice, "/api/rooms/ready", { roomId: s0.room.id });
    const started = await (await post(bob, "/api/rooms/ready", { roomId: s0.room.id })).json();
    return { code, starter: started.starterSide };
  };
  const jarFor = (s, a = alice, b = bob) => (s === "for" ? a : b);
  const syncOf = async (j, code) => await (await j.fetch(`/api/rooms/${code}/sync?rev=0`)).json();
  const waitJobsSettled = async (j, code, extraMs = 0) =>
    waitFor(async () => {
      const s = await syncOf(j, code);
      const busy = s.jobs.filter((x) => x.status === "queued" || x.status === "running");
      if (busy.length === 0 && s.claims.every((c) => c.status !== "checking")) return s;
      return null;
    }, 60000, "jobs settled").then(async (s) => { await sleep(extraMs); return s; });

  // ================= Debate A: full scoring flow =================
  const A = await makeRoom(2, "Stage 4 scoring flow debate");
  const starterJarA = jarFor(A.starter);
  const otherJarA = jarFor(A.starter === "for" ? "against" : "for");
  const otherSideA = A.starter === "for" ? "against" : "for";

  const t1 = await post(starterJarA, `/api/rooms/${A.code}/turns`, {
    content: `[[claim: Water boils at 100C at sea level fact-true.]] [[claim: The Great Wall is visible from the moon fact-false.]] [[fallacy: Ad hominem|major]] [[opinion: I feel strongly about this topic.]]`,
  });
  check("A turn 1 accepted", t1.status === 201, `status=${t1.status}`);
  const turn1Id = (await t1.json()).turn.id;

  // Live facts after turn 1 verdicts: base 50 + true(+0.85) + false(-7.2) -> 43.5
  const s1 = await waitFor(async () => {
    const s = await syncOf(alice, A.code);
    const done = s.claims.filter((c) => c.turnId === turn1Id && c.status === "done").length;
    const fallaciesJob = s.jobs.find((x) => x.type === "fallacies" && x.turnId === turn1Id);
    if (done >= 2 && fallaciesJob?.status === "done") return s;
    return null;
  }, 60000, "turn 1 verdicts + fallacies");
  const starterFacts = factsFormula(s1.claims.filter((c) => c.turnId === turn1Id));
  check("live facts follow formula (43.5)", Math.abs(s1.liveScores[A.starter] - starterFacts) < 0.01 && starterFacts === 43.5, `live=${s1.liveScores[A.starter]} formula=${starterFacts}`);

  // fallacy marker detected on turn 1
  const fallTurn1 = s1.turns.find((t) => t.id === turn1Id);
  check(
    "fallacy marker detected (Ad hominem, major)",
    fallTurn1?.fallacies?.length === 1 && fallTurn1.fallacies[0].severity === "major",
    JSON.stringify(fallTurn1?.fallacies?.map((f) => f.name))
  );

  // round 1 judged after turn 2 completes the round
  await sleep(2100);
  const t2 = await post(otherJarA, `/api/rooms/${A.code}/turns`, {
    content: `[[claim: Cats sleep fact-true sixteen hours a day.]] [[claim: Water boils at 100C at sea level fact-true.]]`,
  });
  check("A turn 2 accepted", t2.status === 201, `status=${t2.status}`);
  const s2 = await waitFor(async () => {
    const s = await syncOf(alice, A.code);
    const r1 = s.scores.find((x) => x.kind === "round" && x.round === 1);
    if (r1) return s;
    return null;
  }, 60000, "round 1 judged");
  const r1for = s2.scores.find((x) => x.kind === "round" && x.round === 1 && x.side === "for");
  const r1against = s2.scores.find((x) => x.kind === "round" && x.round === 1 && x.side === "against");
  check(
    "round 1 judge rows (mock: for 15/14, against 17/16)",
    r1for?.logicStructure === 15 && r1for?.logicRebuttal === 14 && r1against?.logicStructure === 17 && r1against?.logicRebuttal === 16,
    JSON.stringify({ f: [r1for?.logicStructure, r1for?.logicRebuttal], a: [r1against?.logicStructure, r1against?.logicRebuttal] })
  );

  // duplicate claim in turn 2 scores nothing
  const dup = s2.claims.find((c) => c.claimText.toLowerCase().includes("water boils") && c.turnId !== turn1Id);
  check("duplicate linked", !!dup?.duplicateOf, `dupOf=${dup?.duplicateOf?.slice(0, 8)}`);

  // turns 3-4 (round 2) with a judge failure on round 2
  await sleep(2100);
  const t3 = await post(starterJarA, `/api/rooms/${A.code}/turns`, {
    content: `Closing: judge-error should fail this round's judge. [[claim: The moon has no atmosphere fact-true.]]`,
  });
  check("A turn 3 accepted", t3.status === 201, `status=${t3.status}`);
  await sleep(2100);
  const t4 = await post(otherJarA, `/api/rooms/${A.code}/turns`, {
    content: `Final rebuttal: the opposition never addressed the boiling point. [[claim: Gold is heavier than fact-true aluminum.]]`,
  });
  check("A turn 4 accepted (finishes debate)", t4.status === 201, `status=${t4.status}`);

  const sFinal = await waitFor(async () => {
    const s = await syncOf(alice, A.code);
    const fin = s.scores.find((x) => x.kind === "final");
    if (fin) return s;
    return null;
  }, 90000, "final scores");
  const rj2 = sFinal.jobs.find((x) => x.type === "round_judge" && sFinal.scores.find((sc) => sc.kind === "round" && sc.round === 2));
  check(
    "round 2 judge failed gracefully (judge-error)",
    !sFinal.scores.find((x) => x.kind === "round" && x.round === 2) &&
      sFinal.jobs.some((x) => x.type === "round_judge" && x.status === "failed"),
    "round2 rows absent + job failed"
  );

  // expected aggregation (mirrors formula; round 2 rows missing -> average over round 1 only)
  const exp = {};
  for (const side of ["for", "against"]) {
    const sideTurnIds = sFinal.turns.filter((t) => t.side === side).map((t) => t.id);
    const sideClaims = sFinal.claims.filter((c) => sideTurnIds.includes(c.turnId));
    const facts = factsFormula(sideClaims);
    const fallacies = sFinal.turns.filter((t) => t.side === side).flatMap((t) => t.fallacies);
    const flScore = fallacyScore(fallacies);
    const judgedRounds = sFinal.scores.filter((x) => x.kind === "round" && x.side === side);
    const structure = judgedRounds.length ? judgedRounds.reduce((a, r) => a + r.logicStructure, 0) / judgedRounds.length : 0;
    const rebuttal = judgedRounds.length ? judgedRounds.reduce((a, r) => a + r.logicRebuttal, 0) / judgedRounds.length : 0;
    const rh = (v) => Math.round(v * 2) / 2;
    exp[side] = {
      facts: rh(facts),
      structure: rh(structure),
      rebuttal: rh(rebuttal),
      fallacies: flScore,
      total: rh(rh(facts) + rh(structure) + rh(rebuttal) + flScore),
    };
  }
  const finFor = sFinal.scores.find((x) => x.kind === "final" && x.side === "for");
  const finAgainst = sFinal.scores.find((x) => x.kind === "final" && x.side === "against");
  check(
    "final rows match formula (for)",
    finFor.facts === exp.for.facts && finFor.logicStructure === exp.for.structure && finFor.logicRebuttal === exp.for.rebuttal && finFor.logicFallacies === exp.for.fallacies && finFor.total === exp.for.total,
    JSON.stringify({ got: [finFor.facts, finFor.logicStructure, finFor.logicRebuttal, finFor.logicFallacies, finFor.total], exp: Object.values(exp.for) })
  );
  check(
    "final rows match formula (against)",
    finAgainst.total === exp.against.total && finAgainst.facts === exp.against.facts && finAgainst.logicFallacies === exp.against.fallacies,
    JSON.stringify({ got: [finAgainst.facts, finAgainst.total], exp: [exp.against.facts, exp.against.total] })
  );

  const expectedWinner = exp.for.total > exp.against.total ? "for" : exp.against.total > exp.for.total ? "against" : null;
  check("winner from totals", sFinal.room.winnerSide === expectedWinner, `winner=${sFinal.room.winnerSide} expected=${expectedWinner} (for=${exp.for.total} against=${exp.against.total})`);

  // ================= Debate B: forced draw =================
  const B = await makeRoom(1, "Stage 4 draw debate draw-please");
  const starterJarB = jarFor(B.starter);
  const otherJarB = jarFor(B.starter === "for" ? "against" : "for");
  await sleep(2100);
  await post(starterJarB, `/api/rooms/${B.code}/turns`, {
    content: `[[opinion: draw-please I simply like turtles more.]]`,
  });
  await sleep(2100);
  await post(otherJarB, `/api/rooms/${B.code}/turns`, {
    content: `[[opinion: draw-please And I respectfully prefer tortoises.]]`,
  });
  const sB = await waitFor(async () => {
    const s = await syncOf(alice, B.code);
    const fin = s.scores.find((x) => x.kind === "final");
    if (fin) return s;
    return null;
  }, 90000, "debate B final");
  const bFor = sB.scores.find((x) => x.kind === "final" && x.side === "for");
  const bAgainst = sB.scores.find((x) => x.kind === "final" && x.side === "against");
  check(
    "exact tie -> draw (no winner)",
    bFor.total === bAgainst.total && sB.room.winnerSide === null,
    `totals=${bFor.total}/${bAgainst.total} winner=${sB.room.winnerSide}`
  );
  check("no claims -> facts stay 50", bFor.facts === 50 && bAgainst.facts === 50, `facts=${bFor.facts}/${bAgainst.facts}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
};

run().catch((e) => {
  console.error("STAGE4 ERROR:", e);
  process.exit(2);
});
