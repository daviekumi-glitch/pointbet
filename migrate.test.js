/* An older build left its cached seed list in sessionStorage. The new build must not trust it. */
const { JSDOM } = require("jsdom");
const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
const ok = (m) => console.log("PASS:", m);
(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const oldSeed = [{ league: "Premier League", home: "Arsenal", away: "Chelsea", kick: "17:30", id: "fallback-0", status: "", homeScore: null, awayScore: null }];
  const dom = await JSDOM.fromURL("http://127.0.0.1:8123/index.html", { runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(w) {
      { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); }
      if (!w.crypto.getRandomValues) w.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = 1; return a; };
      // what the previous build left behind: a seed list, and a fixture list in an older shape
      w.sessionStorage.setItem("pointbet.fixtures." + today, JSON.stringify(oldSeed));
      w.sessionStorage.setItem("wb.fixtures.v2." + today, JSON.stringify({ at: Date.now(), source: "seed", list: oldSeed }));
      w.fetch = (...a) => fetch(...a);
    } });
  const w = dom.window;
  await new Promise((r) => setTimeout(r, 3500));
  const names = w.eval("state.fixtures.map(f => f.home + ' v ' + f.away)");
  const src = w.eval("state.fixtureSource");
  console.log("source:", src, "| matches:", names.length);
  if (src === "seed" || names.length <= 1) fail("the old cached seed list was trusted");
  ok("old build's cached seed list is ignored, real feed used (" + names.length + " matches)");
  if (w.sessionStorage.getItem("pointbet.fixtures." + today)) fail("old cache entry was left in place");
  ok("old cache entry is cleaned up");
  const KEY = w.eval("FIXTURE_CACHE") + today;
  if (w.sessionStorage.getItem("wb.fixtures.v2." + today)) fail("the previous build's fixture list was left behind");
  ok("an older build's cached fixture list is dropped");
  const stored = JSON.parse(w.sessionStorage.getItem(KEY) || "null");
  if (!stored || !stored.at || stored.list.length < 2) fail("fresh fixtures were not cached under the new key");
  ok("fresh fixtures cached with a timestamp");

  // a stale entry (older than ten minutes) must be refetched, not reused
  w.sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now() - 11 * 60 * 1000, source: "espn", list: oldSeed }));
  await w.eval("loadFixtures()");
  if (w.eval("state.fixtures.length") <= 1) fail("a stale cache entry was reused");
  ok("cache older than ten minutes is refetched so scores stay fresh");
  console.log("ALL MIGRATION CHECKS PASSED"); process.exit(0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
