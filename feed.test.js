/* Runs the real fixture loader against the real ESPN feed and checks what it produces. */
const { JSDOM } = require("jsdom");
(async () => {
  const dom = await JSDOM.fromURL(process.env.WB_URL || "http://127.0.0.1:8123/index.html", {
    beforeParse(w) { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); },
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
  });
  const { window } = dom;
  // give the page the real network, the way a phone would have it
  const realFetch = (...a) => fetch(...a);
  window.fetch = realFetch;
  if (!window.crypto.getRandomValues) window.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; };
  await new Promise((r) => setTimeout(r, 400));
  window.sessionStorage.clear();
  await window.eval("loadFixtures()");
  const st = window.eval("({ n: state.fixtures.length, src: state.fixtureSource, f: state.fixtures })");
  const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
  console.log("source:", st.src, "| matches:", st.n);
  if (st.src === "seed") fail("fell back to the seed card even though ESPN is reachable");
  if (st.n < 5) fail("too few matches loaded");
  const bad = st.f.filter((f) => !f.home || !f.away || f.home === f.away);
  if (bad.length) fail("malformed fixtures: " + bad.length);
  console.log("PASS: real fixtures loaded with valid team names");
  const everton = st.f.find((f) => /Everton/.test(f.home + f.away));
  if (everton) {
    console.log("sample:", everton.home, "v", everton.away, "|", everton.kick, "|", everton.status, "|", everton.country, "/", everton.league);
    if (!/Everton/.test(everton.home)) fail("home/away reversed for Everton v Liverpool");
    console.log("PASS: home and away are the right way round (Everton at home)");
  }
  const unsafe = st.f.filter((f) => f.status !== "Finished" && f.homeScore !== null);
  if (unsafe.length) fail("an unfinished match carries a settling score");
  console.log("PASS: no unfinished match can settle a bet");
  const doc = window.document;
  window.eval("paintView()");
  console.log("cards on screen:", doc.querySelectorAll(".mcard").length);
  if (!doc.querySelectorAll(".mcard").length) fail("no cards rendered from real data");
  console.log("PASS: real matches render as cards");
  console.log("ALL FEED CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
