/* Opens every game from the lobby and plays it, checking the balance moves the way the rules say. */
const { JSDOM } = require("jsdom");
const URL_ = process.env.WB_URL || "http://127.0.0.1:8123/index.html";
const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
let pass = 0;
const ok = (m) => { pass++; console.log("PASS:", m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const dom = await JSDOM.fromURL(URL_, {
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(w) {
      if (!w.crypto.getRandomValues) w.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 256) | 0; return a; };
      w.fetch = () => Promise.reject(new Error("offline"));
      w.__wbFastAnim = true;                                   // run animations in a blink
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
      w.localStorage.clear();
      { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); }
    },
  });
  const w = dom.window, d = w.document;
  await wait(1800);
  const click = (el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  const bal = () => Number(d.getElementById("balanceValue").textContent.replace(/,/g, ""));
  const state = () => JSON.parse(w.localStorage.getItem("pointbet.v1"));
  const exact = () => state().balance;

  click(d.querySelector('[data-tab="casino"]'));
  await wait(50);
  if (!d.querySelector("#casinoRoot")) fail("casino mount point missing");
  ok("casino tab mounts");

  // ---- the lobby: chips filter, search finds, stars stick
  const tileNames = () => [...d.querySelectorAll(".ctile .cname")].map((x) => x.textContent);
  click(d.querySelector('[data-ccat="crash"]')); await wait(20);
  const crashNames = tileNames();
  if (!(crashNames.includes("Aviator") && crashNames.includes("JetX") && !crashNames.includes("Multi Hot 5"))) fail("Crash chip filter wrong: " + crashNames);
  ok("Crash chip shows only crash games (" + crashNames.length + ")");
  click(d.querySelector('[data-ccat="slots"]')); await wait(20);
  if (tileNames().join() !== "Multi Hot 5,Casino Island") fail("Slots chip wrong: " + tileNames());
  ok("Slots chip shows only the slots");
  click(d.querySelector('[data-ccat="home"]')); await wait(20);
  click(d.querySelector('[data-cstar="jetx"]')); await wait(20);
  if (!JSON.stringify(state().casinoUi).includes("jetx")) fail("star not saved");
  ok("starring a game is remembered");
  click(d.querySelector('[data-ccat="star"]')); await wait(20);
  if (tileNames().join() !== "JetX") fail("Favourites should show only JetX: " + tileNames());
  ok("Favourites chip shows the starred game");
  click(d.querySelector('[data-ccat="home"]')); await wait(20);

  // ---- every game opens, and the back button returns to the lobby
  for (const id of ["aviator", "airace", "jetx", "navigator", "furyflight", "wheelofluck", "chickenroute", "multihot5", "casinoisland"]) {
    click(d.querySelector(`[data-cgame="${id}"]`)); await wait(40);
    if (!d.querySelector(".gbar")) fail(id + " did not open");
    const title = d.querySelector(".gtitle").textContent;
    click(d.querySelector("[data-cback]")); await wait(30);
    if (!d.querySelector(".cgrid")) fail("back from " + id + " did not return to the lobby");
    ok("opens and closes: " + title);
  }

  // ---- recently played shows up on Home
  click(d.querySelector('[data-ccat="home"]')); await wait(20);
  if (!/Recently Played/.test(d.getElementById("casinoRoot").textContent)) fail("Recently Played section missing");
  ok("Home shows a Recently Played section after playing");

  // ---- WHEEL: stake leaves, a spin pays by its slice
  click(d.querySelector('[data-cgame="wheelofluck"]')); await wait(40);
  d.getElementById("ws").value = "10";
  const b0 = exact();
  click(d.querySelector("[data-wspin]")); await wait(300);
  const b1 = exact();
  if (!(b1 <= b0 - 10 + 400.001)) fail("wheel balance looks wrong " + b0 + " -> " + b1);
  const lastWheel = state().ledger.filter((l) => l.type === "casino");
  if (!lastWheel.length) fail("wheel wrote nothing to the ledger");
  const stakeRow = lastWheel.find((l) => /stake/.test(l.note));
  if (!stakeRow || stakeRow.amount !== -10) fail("wheel stake row wrong: " + JSON.stringify(stakeRow));
  ok("wheel takes the 10 point stake and settles by the slice (" + b0 + " -> " + b1 + ")");
  if (!/Landed on/.test(d.getElementById("winfo").textContent)) fail("wheel did not say where it landed");
  ok("wheel announces where it landed");
  click(d.querySelector("[data-cback]")); await wait(30);

  // ---- SLOTS
  click(d.querySelector('[data-cgame="multihot5"]')); await wait(40);
  d.getElementById("ss").value = "20";
  const s0 = exact();
  click(d.querySelector("[data-sspin]")); await wait(400);
  const s1 = exact();
  const slotRows = state().ledger.filter((l) => l.type === "casino" && /Multi Hot 5/.test(l.note));
  if (!slotRows.some((l) => l.amount === -20)) fail("slot stake of 20 not charged");
  const net = Math.round((s1 - s0) * 100) / 100;
  const won = slotRows.filter((l) => l.amount > 0).reduce((a, l) => a + l.amount, 0);
  if (Math.abs(net - (won - 20)) > 0.011) fail("slot balance does not equal win minus stake: " + net + " vs " + (won - 20));
  ok("slots charge 20 and the balance equals winnings minus stake (net " + net + ")");
  if (d.querySelectorAll(".reel").length !== 3) fail("slots should show 3 reels");
  ok("slots show three reels");
  click(d.querySelector("[data-cback]")); await wait(30);

  // ---- a stake bigger than the balance is refused and costs nothing
  click(d.querySelector('[data-cgame="multihot5"]')); await wait(40);
  d.getElementById("ss").value = "999999";
  const r0 = exact();
  click(d.querySelector("[data-sspin]")); await wait(100);
  if (exact() !== r0) fail("an unaffordable stake changed the balance");
  ok("a stake above the balance is refused and costs nothing");
  d.getElementById("ss").value = "0";
  click(d.querySelector("[data-sspin]")); await wait(100);
  if (exact() !== r0) fail("a zero stake changed the balance");
  ok("a zero stake is refused and costs nothing");
  click(d.querySelector("[data-cback]")); await wait(30);

  // ---- CHICKEN ROUTE: start, step, cash out
  click(d.querySelector('[data-cgame="chickenroute"]')); await wait(40);
  click(d.querySelector('[data-clvl="easy"]')); await wait(20);
  d.getElementById("chs").value = "10";
  const c0 = exact();
  click(d.querySelector("[data-chstart]")); await wait(200);
  if (exact() !== c0 - 10) fail("chicken stake not taken: " + c0 + " -> " + exact());
  ok("chicken route takes the stake when it starts");
  if (!d.querySelector("[data-chstep]")) fail("no step button once started");
  let hit = false, cashed = false;
  for (let i = 0; i < 30 && !hit && !cashed; i++) {
    const stepBtn = d.querySelector("[data-chstep]");
    if (!stepBtn) { hit = true; break; }
    click(stepBtn); await wait(20);
    if (!d.querySelector("[data-chstep]")) { hit = true; break; }
    const cash = d.querySelector("[data-chcash]");
    if (i >= 1 && cash && !cash.disabled) { click(cash); await wait(60); cashed = true; }
  }
  const c1 = exact();
  if (cashed) {
    if (!(c1 > c0 - 10)) fail("cashing out after safe steps should pay more than the stake back: " + c0 + " -> " + c1);
    ok("cashing out after safe steps pays out (" + c0 + " -> " + c1 + ")");
  } else {
    if (c1 !== c0 - 10) fail("a hit should cost exactly the stake: " + c0 + " -> " + c1);
    ok("a hit costs exactly the stake (" + c0 + " -> " + c1 + ")");
  }
  click(d.querySelector("[data-cback]")); await wait(30);

  // ---- CRASH: Aviator, two bets, auto cash out
  click(d.querySelector('[data-cgame="aviator"]')); await wait(60);
  if (d.querySelectorAll(".cbet").length !== 2) fail("Aviator should have two bet panels");
  ok("Aviator has two independent bet panels");
  const a0 = exact();
  d.getElementById("cs0").value = "10";
  click(d.querySelector('[data-cgo="0"]')); await wait(40);
  if (exact() !== a0 - 10) fail("aviator bet 1 stake not taken: " + a0 + " -> " + exact());
  ok("placing bet 1 takes its stake");
  d.getElementById("cs1").value = "25";
  click(d.querySelector('[data-cgo="1"]')); await wait(40);
  if (exact() !== a0 - 35) fail("aviator bet 2 stake not taken: " + exact());
  ok("bet 2 is separate: both stakes are held (" + (a0 - exact()) + " total)");
  // cancelling a queued bet gives the stake straight back
  click(d.querySelector('[data-cgo="1"]')); await wait(40);
  if (exact() !== a0 - 10) fail("cancelling bet 2 did not refund it: " + exact());
  ok("cancelling a queued bet refunds it in full");
  click(d.querySelector("[data-cback]")); await wait(60);
  if (exact() !== a0) fail("leaving before take off should refund queued bets: " + a0 + " vs " + exact());
  ok("leaving before take off hands every queued bet back");

  // ---- the ledger always reconciles with the balance
  const st = state();
  const sum = st.ledger.reduce((a, l) => a + l.amount, 0);
  const diff = Math.abs(sum - st.balance);
  if (diff > 0.011 && !st.ledger.some((l) => l.type === "reset")) fail("ledger does not add up to the balance: " + sum + " vs " + st.balance);
  ok("the ledger adds up to the balance");

  console.log("\nALL CASINO SCREEN CHECKS PASSED (" + pass + ")");
  process.exit(0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
