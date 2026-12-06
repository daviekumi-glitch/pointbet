/* The loading screen: it shows, it progresses, and it always leaves. */
const { JSDOM } = require("jsdom");
const URL_ = process.env.WB_URL || "http://127.0.0.1:8123/index.html";
const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
const ok = (m) => console.log("PASS:", m);

async function open(networkMode) {
  const dom = await JSDOM.fromURL(URL_, { runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(w) {
      { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); }
      if (!w.crypto.getRandomValues) w.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; };
      if (networkMode === "dead") w.fetch = () => Promise.reject(new Error("no signal"));
      if (networkMode === "hang") w.fetch = () => new Promise(() => {});   // never answers
      if (networkMode === "live") w.fetch = (...a) => fetch(...a);
    } });
  return dom.window;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // 1. it is on screen at the start, with the right words
  let w = await open("live");
  let d = w.document;
  const sp = d.getElementById("splash");
  if (!sp) fail("no splash element");
  if (!/Loading/.test(sp.textContent)) fail("splash lacks the Loading text");
  if (!/Preparing everything for you|Getting today|Setting your odds|Ready/.test(sp.textContent)) fail("splash lacks the caption");
  ok("splash shows 'Loading...' and the caption");

  // 2. the bar is mid-way while data loads, not a fake timer: slow the network down and look
  w.close();
  const slow = await JSDOM.fromURL(URL_, { runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(win) {
      if (!win.crypto.getRandomValues) win.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = 1; return a; };
      win.fetch = (...a) => new Promise((res) => setTimeout(() => res(fetch(...a)), 1200));
    } });
  await wait(300);
  const mid = parseFloat(slow.window.document.getElementById("splashFill").style.width || "0");
  if (!(mid > 6 && mid < 100)) fail("bar should be part-way while data loads, was " + mid + "%");
  if (!/matches/i.test(slow.window.document.getElementById("splashNote").textContent)) fail("caption did not say what it is doing");
  ok("bar is part-way (" + mid + "%) while matches load, and says so");
  // sample the bar right as loading ends, before the splash removes itself
  let top = 0;
  for (let i = 0; i < 40; i++) {
    const f = slow.window.document.getElementById("splashFill");
    if (f) top = Math.max(top, parseFloat(f.style.width || "0"));
    await wait(100);
  }
  if (top !== 100) fail("bar never reached 100%, peaked at " + top + "%");
  ok("bar reaches 100% when loading ends");
  if (slow.window.document.getElementById("splash")) fail("splash did not remove itself from the page");
  ok("splash removes itself afterwards, leaving no overlay behind");
  slow.window.close();
  w = await open("live"); d = w.document;

  // 3. it stays up for the minimum time, then leaves
  const stillThere = () => d.getElementById("splash") && !d.getElementById("splash").classList.contains("gone");
  await wait(400);
  if (!stillThere()) fail("splash vanished too fast (flash)");
  ok("splash does not flash away");
  await wait(2600);
  if (stillThere()) fail("splash never left after loading finished");
  ok("splash leaves once the app is ready");
  if (!d.querySelector(".mcard")) fail("app not usable after the splash");
  ok("app is on screen behind it");
  w.close();

  // 4. no signal at all: still leaves, still shows matches from the seed card
  w = await open("dead"); d = w.document;
  await wait(3200);
  if (d.getElementById("splash") && !d.getElementById("splash").classList.contains("gone")) fail("splash stuck with no network");
  if (!d.querySelector(".mcard")) fail("no matches shown offline");
  ok("no signal: splash still leaves and matches still show");
  w.close();

  // 5. a network that never answers must not trap anyone
  w = await open("hang"); d = w.document;
  await wait(8300);
  const spl = d.getElementById("splash");
  if (spl && !spl.classList.contains("gone")) fail("a hanging network trapped the user on the splash");
  ok("a network that never answers cannot trap the splash (7s cap)");
  w.close();

  console.log("ALL SPLASH CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
