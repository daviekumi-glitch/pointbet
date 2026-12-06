/* BetMalawi casino rules, kept apart from the page so every game can be tested on its own.
   Points only. Each round is decided by a fair number taken from a seed and a counter,
   so the outcome is fixed before play and can be checked afterwards.
   Nothing here touches money: stakes and wins are points. */
"use strict";
(function (root) {
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  const LIMITS = { MIN_STAKE: 1, MAX_STAKE: 5000, MAX_WIN_MULT: 10000 };

  /* ------------------------------------------------------------------
     Crash games: Aviator, JetX, Navigator, Air Ace, Fury Flight.
     A fair number r in [0,1) becomes a crash point. With a 3% edge the chance of
     reaching multiplier m is 0.97 / m, so the return to the player is 97%.
       crash = 0.97 / (1 - r), never below 1.00 (an instant crash).               */
  function crashPoint(r, edge) {
    const e = edge === undefined ? 0.03 : edge;
    const safe = clamp(r, 0, 0.999999);
    const raw = (1 - e) / (1 - safe);
    return Math.min(LIMITS.MAX_WIN_MULT, Math.max(1, Math.floor(raw * 100) / 100));
  }
  // how the multiplier climbs with time on screen: slow at first, then faster
  function multiplierAt(ms, speed) {
    const s = (speed || 1) * ms / 1000;
    return Math.max(1, round2(Math.pow(Math.E, 0.0665 * s * (1 + s / 40))));
  }
  // the time at which a given multiplier is reached, the inverse of multiplierAt
  function timeAt(mult, speed) {
    let lo = 0, hi = 600000;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (multiplierAt(mid, speed) < mult) lo = mid; else hi = mid;
    }
    return hi;
  }
  /* One crash bet. cashAt is the multiplier the player took (manual or auto).
     It pays only if the plane is still flying at that multiplier.                  */
  function crashSettle(stake, crash, cashAt) {
    if (!cashAt || cashAt < 1.01) return { win: false, payout: 0, mult: 0 };
    if (cashAt >= crash) return { win: false, payout: 0, mult: 0 };
    return { win: true, payout: round2(stake * cashAt), mult: round2(cashAt) };
  }

  /* ------------------------------------------------------------------
     Chicken Route (Chicken Road): the chicken crosses lanes one step at a time.
     Each step can be safe or a hit. Cash out after any safe step for the multiplier
     reached. Harder levels hit more often and pay more per step.                   */
  const CHICKEN_LEVELS = {
    easy:   { label: "Easy",   safe: 0.96, steps: 24 },
    medium: { label: "Medium", safe: 0.88, steps: 22 },
    hard:   { label: "Hard",   safe: 0.78, steps: 20 },
    hardcore: { label: "Hardcore", safe: 0.62, steps: 15 },
  };
  // multiplier after n safe steps: fair price for surviving n steps, less a 3% edge
  function chickenMultiplier(level, n) {
    const L = CHICKEN_LEVELS[level];
    if (!L || n <= 0) return 1;
    return Math.max(1.01, round2(0.97 / Math.pow(L.safe, n)));
  }
  // which step the chicken is hit on (1-based), or 0 if it survives every lane
  function chickenHitStep(level, r) {
    const L = CHICKEN_LEVELS[level];
    // r is spread across the steps: survive n steps with probability safe^n
    for (let n = 1; n <= L.steps; n++) {
      const surviveN = Math.pow(L.safe, n);
      if (r >= surviveN) return n;           // r above the survival line: hit on step n
    }
    return 0;
  }
  function chickenCashout(level, stake, stepsCleared, hitStep) {
    if (hitStep && stepsCleared >= hitStep) return { win: false, payout: 0, mult: 0 };
    if (stepsCleared < 1) return { win: false, payout: 0, mult: 0 };
    const mult = chickenMultiplier(level, stepsCleared);
    return { win: true, payout: round2(stake * mult), mult };
  }

  /* ------------------------------------------------------------------
     Wheel of Luck: one spin, segments with multipliers. The weights are set so the
     return is 96%.                                                                 */
  const WHEEL_SEGMENTS = [
    { label: "0x",   mult: 0,   weight: 75.2, color: "#2a2340" },
    { label: "1.5x", mult: 1.5, weight: 28,   color: "#3b2f7a" },
    { label: "2x",   mult: 2,   weight: 12,   color: "#5b3fd1" },
    { label: "3x",   mult: 3,   weight: 6,    color: "#8a4fff" },
    { label: "5x",   mult: 5,   weight: 2.4,  color: "#c24bd6" },
    { label: "10x",  mult: 10,  weight: 0.8,  color: "#ff5db1" },
    { label: "20x",  mult: 20,  weight: 0.4,  color: "#ffb347" },
    { label: "40x",  mult: 40,  weight: 0.2,  color: "#ffd84d" },
  ];
  // weights solved so the return is exactly 96%:  sum(weight x mult) / sum(weight) = 0.96
  function wheelReturn() {
    const total = WHEEL_SEGMENTS.reduce((a, s) => a + s.weight, 0);
    return WHEEL_SEGMENTS.reduce((a, s) => a + (s.weight / total) * s.mult, 0);
  }
  function wheelSpin(r) {
    const total = WHEEL_SEGMENTS.reduce((a, s) => a + s.weight, 0);
    let at = clamp(r, 0, 0.999999) * total;
    for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
      at -= WHEEL_SEGMENTS[i].weight;
      if (at < 0) return { index: i, seg: WHEEL_SEGMENTS[i] };
    }
    return { index: WHEEL_SEGMENTS.length - 1, seg: WHEEL_SEGMENTS[WHEEL_SEGMENTS.length - 1] };
  }
  function wheelSettle(stake, r) {
    const { index, seg } = wheelSpin(r);
    return { index, seg, win: seg.mult > 0, mult: seg.mult, payout: round2(stake * seg.mult) };
  }

  /* ------------------------------------------------------------------
     Slots: Multi Hot 5, Casino Island, 3x3 style. Three reels of symbols with weights.
     A line pays when all three match; a pair of cherries pays a small win.         */
  const SLOT_SYMBOLS = [
    { s: "🍒", name: "cherry", weight: 30, three: 6,   pair: 0.5 },
    { s: "🍋", name: "lemon",  weight: 24, three: 10,  pair: 0.5 },
    { s: "🍊", name: "orange", weight: 18, three: 18,  pair: 1 },
    { s: "🍉", name: "melon",  weight: 12, three: 32,  pair: 1.5 },
    { s: "🔔", name: "bell",   weight: 8,  three: 60,  pair: 3 },
    { s: "⭐", name: "star",   weight: 5,  three: 120, pair: 4 },
    { s: "7️⃣", name: "seven",  weight: 3,  three: 200, pair: 7 },
  ];
  const ONE_CHERRY = 0.75;   // a lone cherry gives back most of the stake
  /* Pays: three alike = "three"; the first two reels alike with a different third = "pair";
     exactly one cherry anywhere (and no pair) = ONE_CHERRY. Prizes were solved against the
     weights so the return is about 95%, and slotReturn() proves it by counting every spin. */
  function pickSymbol(r) {
    const total = SLOT_SYMBOLS.reduce((a, x) => a + x.weight, 0);
    let at = clamp(r, 0, 0.999999) * total;
    for (const x of SLOT_SYMBOLS) { at -= x.weight; if (at < 0) return x; }
    return SLOT_SYMBOLS[0];
  }
  function lineMultiplier(a, b, c) {
    if (a.name === b.name && b.name === c.name) return { mult: a.three, why: "Three " + a.name + "s" };
    if (a.name === b.name) return { mult: a.pair, why: "Pair of " + a.name + "s" };
    const cherries = [a, b, c].filter((x) => x.name === "cherry").length;
    if (cherries === 1) return { mult: ONE_CHERRY, why: "One cherry" };
    return { mult: 0, why: "No line" };
  }
  // three fair numbers, one per reel
  function slotSettle(stake, rs) {
    const reels = rs.map(pickSymbol);
    const { mult, why } = lineMultiplier(reels[0], reels[1], reels[2]);
    return { reels: reels.map((x) => x.s), win: mult > 0, mult, why, payout: round2(stake * mult) };
  }
  // exact return: add up every possible spin with its probability
  function slotReturn() {
    const total = SLOT_SYMBOLS.reduce((a, x) => a + x.weight, 0);
    let rtp = 0;
    for (const a of SLOT_SYMBOLS) for (const b of SLOT_SYMBOLS) for (const c of SLOT_SYMBOLS) {
      rtp += (a.weight / total) * (b.weight / total) * (c.weight / total) * lineMultiplier(a, b, c).mult;
    }
    return rtp;
  }
  function slotHitRate() {
    const total = SLOT_SYMBOLS.reduce((a, x) => a + x.weight, 0);
    let hit = 0;
    for (const a of SLOT_SYMBOLS) for (const b of SLOT_SYMBOLS) for (const c of SLOT_SYMBOLS) {
      if (lineMultiplier(a, b, c).mult > 0) hit += (a.weight / total) * (b.weight / total) * (c.weight / total);
    }
    return hit;
  }

  /* ------------------------------------------------------------------
     Validate a stake the way every game does.                                      */
  function checkStake(stake, balance) {
    const s = Number(stake);
    if (!isFinite(s) || s < LIMITS.MIN_STAKE) return { ok: false, why: "Minimum stake is " + LIMITS.MIN_STAKE + " point." };
    if (s > LIMITS.MAX_STAKE) return { ok: false, why: "Maximum stake is " + LIMITS.MAX_STAKE + " points." };
    if (s > balance) return { ok: false, why: "Not enough points." };
    return { ok: true, why: "" };
  }

  /* The lobby: the games, their categories and badges, in the order players see them. */
  const GAMES = [
    { id: "aviator",  name: "Aviator",      kind: "crash",   cats: ["popular", "hot", "crash"],  badge: "",         palette: ["#2a0b14", "#e5173f"] },
    { id: "airace",   name: "Air Ace",      kind: "crash",   cats: ["popular", "crash"],         badge: "4x Bets",  palette: ["#3a1a08", "#ff8a2a"] },
    { id: "jetx",     name: "JetX",         kind: "crash",   cats: ["popular", "hot", "crash"],  badge: "",         palette: ["#0b0b0b", "#ffd21a"] },
    { id: "navigator",name: "Navigator",    kind: "crash",   cats: ["popular", "crash"],         badge: "",         palette: ["#1a1a22", "#c0283c"] },
    { id: "furyflight",name: "Fury Flight", kind: "crash",   cats: ["popular", "hot", "crash"],   badge: "",         palette: ["#3b2a12", "#e8a13a"] },
    { id: "wheelofluck", name: "Wheel of Luck 2", kind: "wheel", cats: ["popular", "instant"],   badge: "Exclusive",palette: ["#2b1448", "#c24bd6"] },
    { id: "chickenroute", name: "Chicken Route", kind: "chicken", cats: ["popular", "hot", "instant"], badge: "NEW", palette: ["#0e3b5a", "#ffb347"] },
    { id: "multihot5", name: "Multi Hot 5", kind: "slot",    cats: ["popular", "slots"],        badge: "3x3 Slot", palette: ["#0e4a24", "#e5173f"] },
    { id: "casinoisland", name: "Casino Island", kind: "slot", cats: ["popular", "hot", "slots"], badge: "",       palette: ["#4a1208", "#ffd21a"] },
  ];
  const CATEGORIES = [
    { id: "home", label: "Home" }, { id: "all", label: "All" }, { id: "popular", label: "Popular" },
    { id: "hot", label: "Hot" }, { id: "crash", label: "Crash" }, { id: "instant", label: "Instant" },
    { id: "slots", label: "Slots" },
  ];

  const api = { LIMITS, round2, crashPoint, multiplierAt, timeAt, crashSettle,
    CHICKEN_LEVELS, chickenMultiplier, chickenHitStep, chickenCashout,
    WHEEL_SEGMENTS, wheelReturn, wheelSpin, wheelSettle,
    SLOT_SYMBOLS, slotSettle, slotReturn, slotHitRate, checkStake, GAMES, CATEGORIES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WbCasino = api;
})(typeof window !== "undefined" ? window : globalThis);
