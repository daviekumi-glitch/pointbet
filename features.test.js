/* Page-level checks for the BetPawa behaviours the goal promises: booking codes, cashout,
   early 1UP and 2UP wins, the Win Bonus in the betslip, and the hourly points reset.
   Everything is driven through the real page, the same way a person would. */
const { JSDOM } = require("jsdom");

(async () => {
  const dom = await JSDOM.fromURL(process.env.WB_URL || "http://127.0.0.1:8123/index.html", {
    beforeParse(w) { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); },
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
  });
  const { window } = dom;
  window.fetch = () => Promise.reject(new Error("offline in test"));
  await new Promise((r) => setTimeout(r, 900));

  const doc = window.document;
  const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
  const ok = (m) => console.log("PASS:", m);
  const ev = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const st = (expr) => window.eval(expr);
  const E = window.WbEngine;
  const f2 = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const balance = () => Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  // matches that were simulated as live must go back to "not started" before a new bet can use them
  const restore = (id) => st(`(() => { const f = state.fixtures.find(x => x.id === ${JSON.stringify(id)});
    f.status = "Scheduled"; f.final = false; f.liveHome = null; f.liveAway = null;
    f.homeScore = null; f.awayScore = null; f.maxHomeLead = 0; f.maxAwayLead = 0; })()`);

  if (!doc.querySelector(".odd")) fail("no odds rendered");
  if (!E) fail("the rules engine did not load");

  /* ---- real bookmaker prices from the feed, not made up ones -------------- */
  const dec = (a) => st("americanToDecimal(" + a + ")");
  const cases = [[105, 2.05], [-155, 1.65], [235, 3.35], [-105, 1.95], [100, 2.0], [-200, 1.5]];
  for (const [us, want] of cases) {
    if (dec(us) !== want) fail(`American ${us} should be ${want} decimal, got ${dec(us)}`);
  }
  ok("American prices convert to decimal the way a bookmaker does");

  const book = st(`bookFromEspn({ odds: [{ moneyline: { home: { close: { odds: 235 } }, away: { close: { odds: 105 } }, draw: { close: { odds: 285 } } },
    total: { over: { close: { line: "o3.5", odds: 125 } }, under: { close: { line: "u3.5", odds: -155 } } } }] })`);
  if (!book || book.home !== 3.35 || book.away !== 2.05 || book.draw !== 3.85) fail("real moneyline was not read: " + JSON.stringify(book));
  if (!book.total || book.total.line !== 3.5 || book.total.over !== 2.25 || book.total.under !== 1.65) fail("real goals total was not read: " + JSON.stringify(book.total));
  ok("real 1X2 and goals total prices are read from the feed (Chelsea v Liverpool 3.35 / 3.85 / 2.05, over 3.5 at 2.25)");
  if (st("bookFromEspn({ odds: [] })") !== null) fail("a match with no prices should fall back to the model, not invent a book");
  ok("a match with no prices falls back to the app's own model");

  // a card carrying real prices shows them, and its goals market uses the real line.
  // The cards are grouped by league, so find the fixture the first card belongs to.
  const firstHome = doc.querySelector(".mcard .teams span").textContent.trim();
  const bookId = st(`state.fixtures.find(f => f.home === ${JSON.stringify(firstHome)}).id`);
  if (!bookId) fail("could not match the first card to a fixture: " + firstHome);
  st(`(() => { const f = state.fixtures.find(x => x.id === ${JSON.stringify(bookId)});
    f.book = { home: 3.35, draw: 3.85, away: 2.05, total: { line: 3.5, over: 2.25, under: 1.65 } }; })()`);
  st("paintView()");
  const cardText = doc.querySelector(".mcard").textContent.replace(/\s+/g, " ");
  for (const want of ["3.85", "2.05", "Over / Under 3.5", "2.25", "1.65"]) {
    if (!cardText.includes(want)) fail("the card does not show the real price " + want + ": " + cardText.slice(0, 220));
  }
  ok("the match card shows the real prices and the real goals line");
  const overBtn = [...doc.querySelectorAll(".odd[data-sel]")].map((el) => JSON.parse(el.dataset.sel))
    .find((p) => p.fixtureId === bookId && p.market === "Over/Under 3.5");
  if (!overBtn) fail("no Over/Under 3.5 market on that card");
  if (overBtn.odds !== 2.25) fail("the 3.5 over selection is priced " + overBtn.odds);
  const overEl = [...doc.querySelectorAll(".odd[data-sel]")].find((el) => {
    const d = JSON.parse(el.dataset.sel);
    return d.fixtureId === bookId && d.market === "Over/Under 3.5";
  });
  ev(overEl);
  if (st("state.slip[0].pick") !== "Over 3.5") fail("the pick did not carry its line: " + st("state.slip[0].pick"));
  ev(doc.querySelector("#slipClear"));
  st(`delete state.fixtures.find(x => x.id === ${JSON.stringify(bookId)}).book; paintView()`);
  ok("picking a goals total carries its line into the slip");

  /* ---- the hourly reset countdown is on screen and ticking ------------------ */
  const clock = doc.querySelector("#resetClock");
  if (!clock) fail("no reset countdown on the page");
  if (!/^Resets in \d{1,2}:\d{2}$/.test(clock.textContent.trim())) fail("countdown is not mm:ss: " + clock.textContent);
  const first = clock.textContent;
  await new Promise((r) => setTimeout(r, 1200));
  if (clock.textContent === first) fail("countdown is not moving");
  ok("hourly reset countdown is visible and counts down (" + clock.textContent.trim() + ")");

  /* ---- the hourly reset puts the points back to the starting balance ------- */
  st("state.balance = 137; state.lastResetAt = Date.now() - 2 * 3600 * 1000;");
  const didReset = st("applyHourlyReset()");
  if (didReset !== true) fail("a reset two hours overdue did not fire");
  if (balance() !== E.RULES.START_POINTS) fail("reset did not restore the starting points: " + balance());
  if (!st("state.ledger[0].note").includes("Hourly points reset")) fail("reset was not written to the statement");
  ok("a missed hour resets the points to " + E.RULES.START_POINTS + " and is written to the statement");

  // a reset that is not due must leave the balance alone
  st("state.balance = 250;");
  const early = st("applyHourlyReset()");
  if (early !== false) fail("a reset fired before the hour was up");
  if (st("state.balance") !== 250) fail("a reset that was not due changed the balance");
  st("paintBalance()");
  ok("no reset before the hour is up, the balance is left alone");

  /* ---- booking codes: a slip can be saved and loaded back ------------------ */
  const allPicks = () => [...doc.querySelectorAll(".odd[data-sel]")].map((el) => JSON.parse(el.dataset.sel));
  ev(doc.querySelector("[data-toggleup]"));  // bring up the 1UP and 2UP markets
  let picks = allPicks();
  if (picks.length < 6) fail("not enough selections to test with");
  const twoFixtures = [];
  picks.forEach((p) => { if (twoFixtures.length < 2 && !twoFixtures.some((q) => q.fixtureId === p.fixtureId)) twoFixtures.push(p); });
  const btnFor = (want) => [...doc.querySelectorAll(".odd[data-sel]")]
    .find((el) => { const d = JSON.parse(el.dataset.sel); return d.fixtureId === want.fixtureId && d.market === want.market && d.pick === want.pick; });
  twoFixtures.forEach((p) => ev(btnFor(p)));
  if (st("state.slip.length") !== 2) fail("two picks did not land in the slip, saw " + st("state.slip.length"));
  const savedKeys = st("state.slip.map(s => s.key).join('|')");
  const code = st("encodeBooking(state.slip, state.slipType)");
  if (!/^WB-.+/.test(code)) fail("booking code was not produced: " + code);
  ok("a booking code is produced from the slip (" + code.slice(0, 14) + "...)");

  ev(doc.querySelector("#slipClear"));
  if (st("state.slip.length") !== 0) fail("Clear did not empty the slip");
  const loaded = st("loadBooking(" + JSON.stringify(code) + ")");
  if (loaded !== true) fail("the booking code would not load");
  if (st("state.slip.map(s => s.key).join('|')") !== savedKeys) fail("the loaded slip is not the one that was saved");
  ok("the booking code loads the same slip back");

  const junk = st("loadBooking('WB-this-is-not-a-code')");
  if (junk !== false) fail("a junk booking code was accepted");
  if (st("state.slip.length") !== 2) fail("a junk booking code wiped the slip");
  ok("a junk booking code is refused and the slip is untouched");

  /* ---- the Win Bonus only appears on a 3+ leg multi with 1.20+ legs -------- */
  ev(doc.querySelector("#tabMulti"));
  const hint = () => doc.querySelector("#bonusHint").textContent;
  if (hint().includes("Win Bonus +")) fail("a 2 leg multi must not show the Win Bonus yet: " + hint());
  ok("2 legs: no Win Bonus, the slip asks for one more (" + hint().slice(0, 40) + "...)");

  // add legs until there are three at 1.20 or more
  const big = allPicks().filter((p) => p.odds >= 1.2 && !st("state.slip.map(s => s.key)").includes(p.key));
  let added = 0;
  for (const p of big) {
    if (st("state.slip.length") >= 3) break;
    if (st("state.slip.map(s => s.fixtureId)").includes(p.fixtureId)) continue;
    ev(btnFor(p)); added++;
  }
  if (st("state.slip.length") !== 3) fail("could not build a 3 leg multi, saw " + st("state.slip.length"));
  const wantPct = E.bonusPercent(st("state.slip"));
  if (!(wantPct > 0)) fail("3 legs at 1.20+ should earn a bonus, engine says " + wantPct);
  if (!hint().includes("Win Bonus +")) fail("the slip does not offer the bonus: " + hint());
  if (!doc.querySelector("#slipSum").textContent.includes("Win Bonus (")) fail("the bonus is not in the payout lines");
  ok("3 legs at 1.20 or more earn a " + wantPct + "% Win Bonus, shown in the slip");

  /* ---- the slip numbers are the engine's numbers -------------------------- */
  const pr = E.priceSlip(st("state.slip"), st("state.stake"), "multi");
  const sumText = doc.querySelector("#slipSum").textContent.replace(/\s+/g, " ");
  if (!sumText.includes(f2(pr.payout))) fail("slip payout " + pr.payout + " is not on screen: " + sumText);
  if (!sumText.includes(f2(pr.tax))) fail("15% tax line missing: " + sumText);
  ok("slip shows the engine's payout " + f2(pr.payout) + " after " + f2(pr.tax) + " tax");

  /* ---- placing the multi takes the stake and lists it in My Bets ---------- */
  const before = balance();
  const stakeTotal = st("slipStakeTotal()");
  ev(doc.querySelector("#slipPlace"));
  await new Promise((r) => setTimeout(r, 150));
  if (balance() !== Math.floor(before - stakeTotal)) fail("stake was not taken: " + before + " -> " + balance());
  const multiBet = st("state.bets[0]");
  if (multiBet.type !== "3-fold") fail("the multi was saved as " + multiBet.type);
  if (Math.abs(multiBet.payout - pr.payout) > 0.01) fail("saved payout " + multiBet.payout + " differs from the slip " + pr.payout);
  ok("the multi is placed, the stake is taken and it is saved with its payout");

  /* ---- 1UP wins the moment the team leads by one -------------------------- */
  const oneUp = allPicks().find((p) => p.market === "1X2 1UP" && p.pick === "Home");
  if (!oneUp) fail("no 1UP Home selection on the page");
  ev(btnFor(oneUp));
  if (st("state.slip.length") !== 1) fail("the slip should hold just the 1UP pick");
  ev(doc.querySelector("#tabSingle"));
  const before1 = balance();
  ev(doc.querySelector("#slipPlace"));
  await new Promise((r) => setTimeout(r, 120));
  const oneUpBet = st("state.bets[0]");
  if (oneUpBet.status !== "open") fail("the 1UP bet did not go on");
  // the match is live and the home side is a goal up, but it is not over
  st(`(() => { const f = state.fixtures.find(x => x.id === ${JSON.stringify(oneUp.fixtureId)});
    f.status = "Live"; f.final = false; f.liveHome = 1; f.liveAway = 0; f.homeScore = null; f.awayScore = null;
    f.maxHomeLead = 1; f.maxAwayLead = 0; })()`);
  st("settleBets()");
  const settled1 = st("state.bets[0]");
  if (settled1.status !== "won") fail("1UP should win on a one goal lead before full time, status is " + settled1.status);
  if (!(balance() > before1)) fail("the 1UP win was not paid");
  ok("1UP pays out on a one goal lead before the match ends");
  restore(oneUp.fixtureId);

  /* ---- 2UP needs two, and the other side leading does not win it ---------- */
  const twoUp = allPicks().find((p) => p.market === "1X2 2UP" && p.pick === "Home");
  const otherFixture = allPicks().find((p) => p.market === "1X2 2UP" && p.pick === "Away");
  if (!twoUp || !otherFixture) fail("no 2UP selections on the page");
  ev(btnFor(twoUp));
  ev(doc.querySelector("#slipPlace"));
  await new Promise((r) => setTimeout(r, 120));
  const leg2 = st("state.bets[0].legs[0]");
  if (leg2.market !== "1X2 2UP" || leg2.pick !== "Home") fail("the 2UP bet did not go on, bets[0] is " + leg2.market + " " + leg2.pick);
  const betId2 = st("state.bets[0].id");
  st(`(() => { const f = state.fixtures.find(x => x.id === ${JSON.stringify(twoUp.fixtureId)});
    f.status = "Live"; f.final = false; f.liveHome = 1; f.liveAway = 0; f.maxHomeLead = 1; f.maxAwayLead = 0; })()`);
  st("settleBets()");
  const stillOpen = st(`state.bets.find(b => b.id === ${JSON.stringify(betId2)}).status`);
  if (stillOpen !== "open") fail("2UP must stay open at a one goal lead, it is " + stillOpen);
  ok("2UP stays open while the lead is only one goal");
  st(`(() => { const f = state.fixtures.find(x => x.id === ${JSON.stringify(twoUp.fixtureId)});
    f.liveHome = 2; f.maxHomeLead = 2; })()`);
  st("settleBets()");
  if (st(`state.bets.find(b => b.id === ${JSON.stringify(betId2)}).status`) !== "won") fail("2UP did not win at a two goal lead");
  ok("2UP wins at a two goal lead");
  restore(twoUp.fixtureId);

  /* ---- cashout: offered on an open bet and paid when taken ---------------- */
  ev(btnFor(otherFixture));
  ev(doc.querySelector("#slipPlace"));
  await new Promise((r) => setTimeout(r, 120));
  const cashBet = st("state.bets[0]");
  if (cashBet.status !== "open" || cashBet.legs[0].pick !== otherFixture.pick) fail("the bet for the cashout test did not go on");
  const offer = st(`cashoutValue(state.bets.find(b => b.id === ${JSON.stringify(cashBet.id)}))`);
  if (!(offer > 0)) fail("no cashout offered on an open bet");
  ev(doc.querySelector('[data-tab="bets"]'));
  const cashBtn = doc.querySelector(`[data-cashout="${cashBet.id}"]`);
  if (!cashBtn) fail("no Cash out button on the open bet");
  const beforeCash = balance();
  ev(cashBtn);
  await new Promise((r) => setTimeout(r, 150));
  const afterBet = st(`state.bets.find(b => b.id === ${JSON.stringify(cashBet.id)})`);
  if (afterBet.status !== "cashed") fail("cash out did not settle the bet, status " + afterBet.status);
  if (Math.abs(balance() - (beforeCash + offer)) > 1.5) fail("cash out paid " + (balance() - beforeCash) + " instead of " + offer);
  ok("cash out is offered on an open bet and pays " + f2(offer) + " points");

  /* ---- My Bets: Open and Settled tabs both work --------------------------- */
  ev(doc.querySelector('[data-bets="done"]'));
  const doneText = doc.body.textContent;
  if (!doneText.includes("WON")) fail("settled bets do not show a WON result");
  if (!doneText.includes("CASHED OUT")) fail("the cashed out bet is not in Settled");
  ev(doc.querySelector('[data-bets="open"]'));
  const openCount = doc.querySelectorAll(".betcard").length;
  const openReal = st("state.bets.filter(b => b.status === 'open').length");
  if (openCount !== openReal) fail(`Open tab shows ${openCount} bets but ${openReal} are open`);
  ok("My Bets Open and Settled tabs list the right bets (" + openReal + " open)");

  console.log("\nALL FEATURE CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("ERROR:", e && e.message); process.exit(1); });
