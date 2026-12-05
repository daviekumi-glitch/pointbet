/* The betting rules, checked against what betPawa Malawi publishes. */
const E = require("./engine.js");
let pass = 0;
const ok = (m) => { pass++; console.log("PASS:", m); };
const fail = (m, extra) => { console.error("FAIL:", m, extra === undefined ? "" : JSON.stringify(extra)); process.exit(1); };
const eq = (a, b, m) => (Math.abs(a - b) < 0.006 ? ok(m) : fail(m, { got: a, want: b }));
const is = (a, b, m) => (a === b ? ok(m) : fail(m, { got: a, want: b }));
const L = (odds, market = "1X2", pick = "Home") => ({ odds, market, pick });

// --- slip pricing, from betPawa's own slip I read: stake 1, odds 5.60
let s = E.priceSlip([L(5.6, "1X2", "Away")], 1, "singles");
eq(s.winnings, 4.6, "stake 1 at 5.60: potential winnings 4.60 (betPawa shows MWK 4.60)");
eq(s.tax, 0.69, "15% withholding tax on 4.60 is 0.69 (betPawa shows MWK 0.69)");
eq(s.payout, 4.91, "payout is 4.91 (betPawa shows MWK 4.91)");
// and the first slip I saw: stake 1 at 1.64
s = E.priceSlip([L(1.64)], 1, "singles");
eq(s.winnings, 0.64, "stake 1 at 1.64: winnings 0.64 (betPawa shows 0.64)");
eq(s.tax, 0.10, "tax 0.10 (betPawa shows 0.10)");
eq(s.payout, 1.54, "payout 1.54 (betPawa shows 1.54)");

// --- Win Bonus rules, straight from their Win Bonus page
is(E.bonusPercent([L(2), L(2)]), 0, "no Win Bonus on a 2 leg multi (multibets of 3+ only)");
is(E.bonusPercent([L(2)]), 0, "no Win Bonus on a single");
if (!(E.bonusPercent([L(2), L(2), L(2)]) > 0)) fail("3 legs at 2.00 should earn a bonus");
ok("a 3 leg multi earns a Win Bonus");
is(E.bonusPercent([L(2), L(2), L(1.19)]), 0, "a leg under 1.20 does not count, so 2 qualifying legs earn nothing");
if (!(E.bonusPercent([L(2), L(2), L(1.2)]) > 0)) fail("a leg at exactly 1.20 should count");
ok("a leg at exactly 1.20 counts");
const many = (n) => Array.from({ length: n }, () => L(1.5));
is(E.bonusPercent(many(60)), 1250, "60 legs gives exactly 1250%");
is(E.bonusPercent(many(80)), 1250, "more than 60 legs never exceeds 1250%");
let prev = 0, mono = true;
for (let n = 3; n <= 60; n++) { const b = E.bonusPercent(many(n)); if (b < prev) mono = false; prev = b; }
if (!mono) fail("the bonus must never fall as legs are added"); ok("the bonus never falls as you add legs");

// the bonus is paid on top of the winnings: betPawa's example "wins 1000, bonus 50% -> 1500"
const slip = E.priceSlip([L(2), L(2), L(2)], 100, "multi");   // odds 8, winnings 700
const expectBonus = 700 * (slip.bonusPct / 100);
eq(slip.bonus, expectBonus, "bonus is bonusPct of the winnings");
eq(slip.payout, 100 + (700 + slip.bonus) - (700 + slip.bonus) * 0.15, "payout = stake + winnings + bonus - 15% tax");

// --- 1UP and 2UP settle early, from their 2UP page
const sc = (h, a, final, mh = 0, ma = 0) => ({ home: h, away: a, final, maxHomeLead: mh, maxAwayLead: ma });
is(E.legOutcome(L(2, "1X2 2UP", "Home"), sc(2, 0, false)), "won", "2UP: home goes 2-0 up mid match, paid at once");
is(E.legOutcome(L(2, "1X2 2UP", "Home"), sc(1, 0, false)), "pending", "2UP: only 1-0 up, still open");
is(E.legOutcome(L(2, "1X2 2UP", "Home"), sc(2, 4, true, 2, 4)), "won", "2UP: home led 2-0 then lost 2-4, bet still paid (comebacks don't matter)");
is(E.legOutcome(L(2, "1X2 2UP", "Away"), sc(2, 4, true, 2, 4)), "won", "2UP: away also led by 2, so Home and Away can both win");
is(E.legOutcome(L(2, "1X2 2UP", "Home"), sc(1, 1, true, 1, 0)), "lost", "2UP: never led by 2 and did not win, so it loses");
is(E.legOutcome(L(2, "1X2 2UP", "Home"), sc(2, 1, true, 1, 0)), "won", "2UP: never led by 2 but won 2-1, normal full-time win still pays");
is(E.legOutcome(L(2, "1X2 1UP", "Home"), sc(1, 0, false)), "won", "1UP: home goes 1-0 up, paid at once");
is(E.legOutcome(L(2, "1X2 1UP", "Away"), sc(0, 3, true, 0, 3)), "won", "1UP: away led, paid");
is(E.legOutcome(L(2, "1X2 1UP", "Draw"), sc(0, 0, false)), "pending", "1UP: draw is not an early payout, waits for full time");
is(E.legOutcome(L(2, "1X2 1UP", "Draw"), sc(1, 1, true, 1, 1)), "won", "1UP: a draw bet wins on a full-time draw");
is(E.legOutcome(L(2, "1X2", "Home"), sc(2, 0, false)), "pending", "normal 1X2 waits for full time even when ahead");
is(E.legOutcome(L(2, "1X2", "Home"), sc(2, 0, true)), "won", "normal 1X2 settles at full time");

// --- settling whole bets
const finalScore = () => sc(2, 0, true, 2, 0);
let bet = { stake: 100, legs: [L(2, "1X2", "Home")], status: "open" };
let r = E.settleBet(bet, finalScore);
is(r.status, "won", "a winning single settles as won");
eq(r.payout, E.priceSlip(bet.legs, 100, "singles").payout, "and pays the priced payout");
bet = { stake: 100, legs: [L(2, "1X2", "Home"), L(2, "1X2", "Away")], status: "open" };
is(E.settleBet(bet, finalScore).status, "lost", "a multi with one losing leg is lost");
is(E.settleBet({ stake: 100, legs: [L(2, "1X2", "Home"), L(2, "1X2", "Home")], status: "open" },
  (l, i) => (l === undefined ? null : null)), null, "a multi with undecided legs stays open");
// a loss ends it even while another leg is still pending
const mixed = { stake: 10, legs: [L(2, "1X2", "Away"), L(2, "1X2", "Home")], status: "open" };
is(E.settleBet(mixed, (leg) => (leg.pick === "Away" ? sc(2, 0, true) : null)).status, "lost", "one lost leg ends the multi without waiting for the rest");
// the 2UP leg in a multi settles early but the multi waits for the other legs
const multi2up = { stake: 10, legs: [L(2, "1X2 2UP", "Home"), L(2, "1X2", "Home")], status: "open" };
is(E.settleBet(multi2up, (leg) => (leg.market === "1X2 2UP" ? sc(2, 0, false) : sc(1, 0, false))), null, "2UP leg won early, but the multi waits for its other leg");

// --- cash out
const open = { stake: 100, legs: [L(2, "1X2", "Home"), L(2, "1X2", "Home")], status: "open" };
if (!(E.cashoutOffer(open, ["pending", "pending"], 8) > 0)) fail("cashout should be offered while legs are open"); ok("cashout is offered while legs are open");
is(E.cashoutOffer(open, ["lost", "pending"], 8), 0, "no cashout once a leg has lost");
is(E.cashoutOffer(open, ["won", "won"], 8), 0, "no cashout once everything is decided");
is(E.cashoutOffer({ ...open, status: "won" }, ["pending", "pending"], 8), 0, "no cashout on a settled bet (betPawa: it is gone for good)");
if (!(E.cashoutOffer(open, ["won", "pending"], 8) > E.cashoutOffer(open, ["pending", "pending"], 8))) fail("cashout should rise as legs win");
ok("cashout rises as legs win");

// --- the hourly reset
const T0 = 1_000_000_000_000;
let st = E.resetState(T0 + 10 * 60 * 1000, T0);
is(st.due, false, "10 minutes in: no reset yet");
is(Math.round(st.remainingMs / 60000), 50, "50 minutes left on the countdown");
st = E.resetState(T0 + 60 * 60 * 1000, T0);
is(st.due, true, "exactly one hour: reset is due");
st = E.resetState(T0 + 61 * 60 * 1000, T0);
is(st.due, true, "an hour and a minute: reset is due");
is(Math.round(st.remainingMs / 60000), 59, "and the next countdown starts from the last whole hour, 59 minutes left");
st = E.resetState(T0 + 3 * 60 * 60 * 1000 + 5 * 60 * 1000, T0);
is(st.missed, 3, "away for 3 hours: counted as 3 missed resets, but only one reset is applied");
is(E.countdown(61 * 1000), "01:01", "countdown formats as mm:ss");
is(E.countdown(0), "00:00", "countdown never goes negative");


/* ---- 1UP and 2UP prices follow betPawa's real ones */
{
  // [full time, 1UP, 2UP] captured from betPawa's pages
  const real = [[1.64, 1.41, 1.61], [5.60, 2.89, 5.57], [3.27, 1.91, 3.25], [2.01, 1.49, 1.97]];
  real.forEach(([ft, u1, u2]) => {
    const m1 = E.earlyOdds(ft, "1UP"), m2 = E.earlyOdds(ft, "2UP");
    if (Math.abs(m1 - u1) > 0.08) fail("1UP price off for FT " + ft, m1 + " vs betPawa " + u1);
    if (Math.abs(m2 - u2) > 0.03) fail("2UP price off for FT " + ft, m2 + " vs betPawa " + u2);
  });
  ok("1UP and 2UP prices match betPawa's four real rows (1UP within 0.08, 2UP within 0.03)");
  for (const ft of [1.05, 1.3, 1.64, 2, 3, 5.6, 12, 40]) {
    const u1 = E.earlyOdds(ft, "1UP"), u2 = E.earlyOdds(ft, "2UP");
    if (!(u1 <= ft + 1e-9)) fail("1UP must never be longer than full time", ft + " -> " + u1);
    if (!(u2 <= ft + 1e-9)) fail("2UP must never be longer than full time", ft + " -> " + u2);
    if (!(u1 <= u2 + 1e-9)) fail("1UP must be shorter than or equal to 2UP", u1 + " vs " + u2);
    if (u1 < 1.01 || u2 < 1.01) fail("early odds must never fall below 1.01");
  }
  ok("1UP <= 2UP <= full time at every price, and never below 1.01");
  const heavy = E.earlyOdds(1.05, "1UP");
  if (!(heavy >= 1.01 && heavy <= 1.05)) fail("a 1.05 favourite should have a 1UP price between 1.01 and 1.05", heavy);
  ok("a very short favourite stays sensible in 1UP (" + heavy + ")");
}


/* ---- the goals total follows whatever line the market uses */
{
  const L = (m, pick) => ({ market: m, pick });
  const F = (h, a) => ({ home: h, away: a, final: true });
  is(E.legOutcome(L("Over/Under 2.5", "Over 2.5"), F(3, 1)), "won", "2.5 over wins at four goals");
  is(E.legOutcome(L("Over/Under 2.5", "Under 2.5"), F(3, 1)), "lost", "2.5 under loses at four goals");
  is(E.legOutcome(L("Over/Under 3.5", "Under 3.5"), F(2, 1)), "won", "3.5 under wins at three goals");
  is(E.legOutcome(L("Over/Under 3.5", "Over 3.5"), F(3, 1)), "won", "3.5 over wins at four goals");
  is(E.legOutcome(L("Over/Under 3.5", "Over 3.5"), F(2, 1)), "lost", "3.5 over loses at three goals");
  is(E.legOutcome(L("Over/Under 1.5", "Under 1.5"), F(1, 0)), "won", "1.5 under wins at one goal");
  is(E.legOutcome(L("Over/Under 3.5", "Over 3.5"), { home: 3, away: 1, final: false }), "pending", "a goals total waits for full time");
  ok("the goals total settles on its own line (2.5, 3.5, 1.5), and only at full time");
}

console.log(`\nALL ${pass} ENGINE CHECKS PASSED`);
