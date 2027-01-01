#!/usr/bin/env node
// Sets up a mid-debate state for UI inspection (fixed accounts, 5-min deadline).
const BASE = process.env.STAGE2_BASE ?? "http://localhost:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const run = async () => {
  const alice = jar();
  const bob = jar();

  const su = async (j, name, email, username) => {
    const r = await post(j, "/api/auth/sign-up/email", {
      email, password: "hunter2hunter2", name, username,
    });
    if (!r.ok && r.status !== 400) throw new Error(`signup ${name}: ${r.status}`);
    if (r.status === 400) {
      // username taken from a previous run -> sign in instead
      const s = await post(j, "/api/auth/sign-in/email", { email, password: "hunter2hunter2" });
      if (!s.ok) throw new Error(`signin ${name}: ${s.status}`);
    }
  };
  await su(alice, "DemoA", "demo-a@test.dev", "debatequeen");
  await su(bob, "DemoB", "demo-b@test.dev", "logiclord");

  const cr = await post(alice, "/api/rooms", {
    topic: "Social media does more harm than good", side: "for", rounds: 3, turnSeconds: 300, charLimit: 500,
  });
  const { code } = await cr.json();
  await post(bob, "/api/rooms/join", { code, role: "against" });
  const sync0 = await (await alice.fetch(`/api/rooms/${code}/sync?rev=0`)).json();
  await post(alice, "/api/rooms/ready", { roomId: sync0.room.id });
  const started = await (await post(bob, "/api/rooms/ready", { roomId: sync0.room.id })).json();
  const starter = started.starterSide;
  console.log("room:", code, "starter:", starter);

  const jarFor = (side) => (side === "for" ? alice : bob);
  // starter submits turn 1; other side submits turn 2; leave turn 3 open
  await post(jarFor(starter), `/api/rooms/${code}/turns`, {
    content:
      "Social media platforms profit from outrage: engagement-optimized feeds measurably increase polarization. Studies by internal teams (e.g. Meta's 2020 research on Instagram and teen girls) show documented harms, and the business model rewards the most inflammatory content. The harm is not incidental — it is the product.",
  });
  await sleep(2100);
  const other = starter === "for" ? "against" : "for";
  await post(jarFor(other), `/api/rooms/${code}/turns`, {
    content:
      "Outrage exists on television and talk radio too. The internet also enabled the Arab Spring, mutual-aid groups and rare-disease communities that had no other home. The medium is not the message — the incentives and the moderation policies are, and those are fixable.",
  });
  await sleep(2100);
  const turn3side = starter; // odd turns belong to the starter
  console.log("open for UI inspection: room", code, "| turn 3 belongs to:", turn3side, "| login as debatequeen (FOR) or logiclord (AGAINST)");
  console.log("url:", `${BASE}/room/${code}`);
};

run().catch((e) => { console.error(e); process.exit(1); });
