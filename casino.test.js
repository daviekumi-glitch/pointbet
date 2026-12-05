/* The casino rules, checked by simulating a lot of rounds, not by trusting the formulas. */
const C = require("./casino.js");
let pass = 0;
const ok = (m) => { pass++; console.log("PASS:", m); };
const fail = (m, got) => { console.error("FAIL:", m, got === undefined ? "" : "(got " + got + ")"); process.exit(1); };
const eq = (a, b, m) => (a === b ? ok(m) : fail(m, a + " vs " + b));
const near = (a, b, tol, m) => (Math.abs(a - b) <= tol ? ok(m + " [" + a.toFixed(4) + "]") : fail(m, a.toFixed(4) + " vs " + b));

// a uniform source. (An xorshift with a modulo is visibly lopsided toward low numbers,
// which made a correct casino look like it kept 8%, so it is not used here.)
const crypto = require("crypto");
const rand = () => crypto.randomBytes(4).readUInt32BE(0) / 4294967296;

/* ---------------- the random source itself must be uniform */
{ const b = new Array(10).fill(0), n = 200000;
  for (let i = 0; i < n; i++) b[Math.floor(rand() * 10)]++;
  const worst = Math.max(...b.map((x) => Math.abs(x / n - 0.1)));
  if (!(worst < 0.004)) fail("test random source is not uniform", worst);
  ok("the random source is uniform (worst bucket off by " + worst.toFixed(4) + ")"); }

/* ---------------- crash: Aviator, JetX, Navigator, Air Ace, Fury Flight */
eq(C.crashPoint(0, 0.03), 1, "crash point never below 1.00");
if (!(C.crashPoint(0.999, 0.03) > 50)) fail("high r should give a big multiplier");
ok("a very high fair number gives a big multiplier");
eq(C.crashPoint(0.5, 0.03), 1.94, "r=0.5 crashes at 1.94 (0.97 / 0.5)");

// the return to the player for a fixed auto cash out target should be ~97%
for (const target of [1.2, 2, 5, 10]) {
  let paid = 0, N = 400000;
  for (let i = 0; i < N; i++) paid += C.crashSettle(1, C.crashPoint(rand(), 0.03), target).payout;
  near(paid / N, 0.97, 0.02, "crash returns ~97% when cashing out at " + target + "x");
}
let instant = 0, N2 = 200000;
for (let i = 0; i < N2; i++) if (C.crashPoint(rand(), 0.03) <= 1) instant++;
// 3% crash below 1.00, and flooring to two decimals shows another ~0.96% as 1.00x: 1 - 0.97/1.01
near(instant / N2, 1 - 0.97 / 1.01, 0.004, "about 3.96% of rounds show 1.00x (every bet loses)");

eq(C.crashSettle(100, 2.5, 2.0).payout, 200, "cashing out at 2.0x before a 2.5x crash pays 200");
eq(C.crashSettle(100, 1.8, 2.0).win, false, "cashing out after the crash pays nothing");
eq(C.crashSettle(100, 2.0, 2.0).win, false, "cashing out exactly at the crash is too late");
eq(C.crashSettle(100, 5, 0).win, false, "never cashing out loses the stake");
eq(C.crashSettle(100, 5, 1.0).win, false, "a cash out below 1.01x is not a win");

// the climb is slow, then fast, and the inverse really inverts it
if (!(C.multiplierAt(5000) > 1 && C.multiplierAt(10000) > C.multiplierAt(5000))) fail("multiplier should rise with time");
ok("multiplier rises with time");
const t = C.timeAt(2.0);
near(C.multiplierAt(t), 2.0, 0.02, "timeAt is the inverse of multiplierAt at 2.0x");
if (!(C.multiplierAt(1000) < 1.2)) fail("it should climb slowly at the start", C.multiplierAt(1000));
ok("it climbs gently in the first second");

/* ---------------- chicken route */
for (const lvl of Object.keys(C.CHICKEN_LEVELS)) {
  const L = C.CHICKEN_LEVELS[lvl];
  eq(C.chickenMultiplier(lvl, 0), 1, lvl + ": no steps pays nothing extra");
  let up = true; for (let n = 2; n <= L.steps; n++) if (C.chickenMultiplier(lvl, n) <= C.chickenMultiplier(lvl, n - 1)) up = false;
  eq(up, true, lvl + ": the multiplier grows with every step");
  // cash out after exactly k steps every time: return should be ~97%
  for (const k of [1, 3, 6]) {
    if (k > L.steps) continue;
    let paid = 0, N = 300000;
    for (let i = 0; i < N; i++) paid += C.chickenCashout(lvl, 1, k, C.chickenHitStep(lvl, rand())).payout;
    near(paid / N, 0.97, 0.03, lvl + ": returns ~97% when cashing out after " + k + " steps");
  }
}
if (!(C.chickenMultiplier("hardcore", 5) > C.chickenMultiplier("easy", 5))) fail("harder levels should pay more per step");
ok("harder levels pay more for the same number of steps");
eq(C.chickenCashout("easy", 100, 3, 3).win, false, "hit on step 3 while trying for step 3 loses");
eq(C.chickenCashout("easy", 100, 2, 3).win, true, "cashing out after step 2, hit would be step 3, wins");
eq(C.chickenCashout("easy", 100, 0, 0).win, false, "cashing out before moving pays nothing");
// r is compared with the survival line safe^n: low r survives every lane, high r is hit early
eq(C.chickenHitStep("easy", 0), 0, "a low fair number crosses every lane on easy");
eq(C.chickenHitStep("easy", 0.999999), 1, "a very high fair number is hit on the first step");
{ // the share of rounds that survive all 24 easy lanes must equal safe^24
  let survive = 0, n = 300000;
  for (let i = 0; i < n; i++) if (C.chickenHitStep("easy", rand()) === 0) survive++;
  near(survive / n, Math.pow(0.96, 24), 0.01, "share crossing all 24 easy lanes matches safe^24"); }

/* ---------------- wheel of luck */
near(C.wheelReturn(), 0.96, 0.02, "wheel return is ~96% by the weights");
let wp = 0, WN = 500000;
for (let i = 0; i < WN; i++) wp += C.wheelSettle(1, rand()).payout;
near(wp / WN, C.wheelReturn(), 0.03, "simulated wheel return matches the weights");
eq(C.wheelSettle(100, 0).seg.label, "0x", "the first slice is a miss");
const seen = new Set(); for (let i = 0; i < 4000; i++) seen.add(C.wheelSettle(1, i / 4000).seg.label);
eq(seen.size, C.WHEEL_SEGMENTS.length, "every wheel segment can come up");
eq(C.wheelSettle(100, 0.999999).seg.label, "40x", "the last slice is the top prize");
eq(C.wheelSettle(10, 0.999999).payout, 400, "top prize pays stake x 40");

/* ---------------- slots */
near(C.slotReturn(), 0.95, 0.01, "slot return is ~95%, counted over every possible spin");
near(C.slotHitRate(), 0.61, 0.02, "about 61% of spins pay something");
let sp = 0, SN = 600000;
for (let i = 0; i < SN; i++) sp += C.slotSettle(1, [rand(), rand(), rand()]).payout;
near(sp / SN, C.slotReturn(), 0.03, "simulated slot return matches the exact figure");
eq(C.slotSettle(10, [0.01, 0.01, 0.01]).payout, 60, "three cherries pays 6x");
eq(C.slotSettle(10, [0.999, 0.999, 0.999]).payout, 2000, "three sevens pays 200x");
eq(C.slotSettle(10, [0.01, 0.01, 0.4]).mult, 0.5, "a cherry pair pays 0.5x");
eq(C.slotSettle(10, [0.01, 0.4, 0.99]).mult, 0.75, "one lone cherry pays 0.75x");
eq(C.slotSettle(10, [0.4, 0.99, 0.6]).win, false, "no cherry and no match loses");
eq(C.slotSettle(10, [0.4, 0.6, 0.4]).win, false, "matching first and third reels is not a pair");
eq(C.slotSettle(10, [0.01, 0.99, 0.01]).mult, 0.5 * 0 + 0, "cherry on reels 1 and 3 is two cherries, not one, so no line");

/* ---------------- stakes and the lobby */
eq(C.checkStake(0, 1000).ok, false, "a zero stake is refused");
eq(C.checkStake(5, 1000).ok, true, "a normal stake is accepted");
eq(C.checkStake(2000, 1000).ok, false, "a stake above the balance is refused");
eq(C.checkStake(99999, 999999).ok, false, "a stake over the maximum is refused");
eq(C.checkStake("abc", 1000).ok, false, "a non-number stake is refused");
const ids = C.GAMES.map((g) => g.id);
eq(new Set(ids).size, ids.length, "every game id is unique");
["aviator", "airace", "jetx", "navigator", "furyflight", "wheelofluck", "chickenroute", "multihot5", "casinoisland"]
  .forEach((id) => eq(ids.includes(id), true, "lobby has " + id));
eq(C.GAMES.every((g) => g.cats.length && g.palette.length === 2), true, "each game has categories and colours");
// the Home screen shows "Most Popular", so a game outside it would be unreachable from Home
eq(C.GAMES.filter((g) => !g.cats.includes("popular")).map((g) => g.name).join(","), "", "every game is reachable from the Home screen");
// every category chip must lead somewhere
C.CATEGORIES.filter((c) => c.id !== "home" && c.id !== "all").forEach((c) =>
  eq(C.GAMES.some((g) => g.cats.includes(c.id)), true, "the " + c.label + " chip has games in it"));

console.log("\nALL CASINO CHECKS PASSED (" + pass + ")");
