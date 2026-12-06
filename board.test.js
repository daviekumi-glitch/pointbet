/* The board must never be nearly empty: a thin or blocked feed still has to leave a usable page,
   and the last good board has to survive a reload when every feed is down. */
const { JSDOM } = require("jsdom");
const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
const ok = (m) => console.log("PASS:", m);

const ONE_EVENT = {
  events: [{
    id: "1", date: new Date().toISOString(),
    status: { type: { state: "pre", shortDetail: "Scheduled" } },
    competitions: [{
      competitors: [
        { homeAway: "home", team: { id: "1", displayName: "Big Bullets" }, score: "0" },
        { homeAway: "away", team: { id: "2", displayName: "Silver Strikers" }, score: "0" },
      ],
      odds: [],
    }],
  }],
};

(async () => {
  const dom = await JSDOM.fromURL(process.env.WB_URL || "http://127.0.0.1:8123/index.html", {
    beforeParse(w) { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); },
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
  });
  const w = dom.window;
  const st = (e) => w.eval(e);
  // wait for the app's own scripts to finish loading before poking at them
  for (let i = 0; i < 40 && !w.eval("typeof loadFixtures === 'function'"); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!w.eval("typeof loadFixtures === 'function'")) fail("the app scripts did not load");

  // 1) a feed that returns a single match must be topped up to a usable board
  w.fetch = (url) => Promise.resolve({ ok: true, json: () => Promise.resolve(/eng\.1/.test(url) ? ONE_EVENT : { events: [] }) });
  w.sessionStorage.clear(); w.localStorage.removeItem("wb.lastfixtures.v1");
  await st("loadFixtures()");
  const thin = st("({ n: state.fixtures.length, src: state.fixtureSource })");
  console.log("thin feed ->", thin.n, "matches from", thin.src);
  if (thin.n < 8) fail("a thin feed left only " + thin.n + " matches on the board");
  if (!/\+seed$/.test(thin.src)) fail("the board was not topped up from the bundled list: " + thin.src);
  ok("a one match feed is topped up to a usable board (" + thin.n + " matches)");

  // 2) the real match from the feed is kept, not thrown away by the top up
  if (!st("state.fixtures.some(f => /Big Bullets/.test(f.home))")) fail("the real match from the feed was dropped");
  ok("the match the feed did return is kept on the board");

  // 3) every feed down: the last good board comes back instead of an empty page
  st("saveLastGoodFixtures(state.fixtures, 'espn')");
  w.fetch = () => Promise.reject(new Error("no signal"));
  w.sessionStorage.clear();
  await st("loadFixtures()");
  const offline = st("({ n: state.fixtures.length, src: state.fixtureSource })");
  console.log("no signal ->", offline.n, "matches from", offline.src);
  if (offline.n < 8) fail("with no signal the board fell to " + offline.n + " matches");
  if (offline.src !== "cached") fail("with no signal the saved board was not used: " + offline.src);
  ok("with every feed down the last good board is shown again (" + offline.n + " matches)");

  // 4) a board saved two days ago is not passed off as today's matches
  st("(() => { const s = JSON.parse(localStorage.getItem('wb.lastfixtures.v1')); s.at = Date.now() - 3*24*3600*1000; localStorage.setItem('wb.lastfixtures.v1', JSON.stringify(s)); })()");
  w.sessionStorage.clear();
  await st("loadFixtures()");
  const stale = st("({ n: state.fixtures.length, src: state.fixtureSource })");
  if (stale.src === "cached") fail("a three day old board was shown as today's");
  ok("a board older than two days is not shown as today (" + stale.src + ", " + stale.n + " matches)");

  console.log("ALL BOARD CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
