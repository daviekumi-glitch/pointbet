/* A real smoke test: load the page in a DOM and use it like a person would. */
const { JSDOM } = require("jsdom");
const path = require("path");

(async () => {
  const dom = await JSDOM.fromURL(process.env.WB_URL || "http://127.0.0.1:8123/index.html", {
    beforeParse(w) { const V = require("./_verified.js"); w.localStorage.setItem(V.KEY, V.VALUE); },
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  window.fetch = () => Promise.reject(new Error("offline in test"));
  if (!window.crypto) window.crypto = {};
  if (!window.crypto.getRandomValues) {
    window.crypto.getRandomValues = (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256); return arr; };
  }
  await new Promise((r) => setTimeout(r, 800));

  const doc = window.document;
  const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
  const ok = (m) => console.log("PASS:", m);

  // a returning verified person must not be stuck behind the sign up flow
  const cover = doc.getElementById("bmOnboard");
  if (cover && !cover.hidden) fail("the sign up flow is covering the app for a verified person");
  if (doc.body.classList.contains("bm-open")) fail("the page is still locked by the sign up flow");
  ok("the app is not covered by the sign up flow");
  if (!doc.querySelector(".odd")) fail("no odds rendered");
  ok("fixtures and odds rendered");


  // --- layout: icon, sportsbook cards, purple bar, bottom nav
  if (!doc.querySelector("img.brandlogo")) fail("BetMalawi logo missing from the top bar");
  ok("BetMalawi logo is in the top bar");
  if (!/BetMalawi/.test(doc.title)) fail("the page title is not BetMalawi: " + doc.title);
  if (!/BetMalawi/.test(doc.querySelector(".brand").getAttribute("aria-label") || "")) fail("the brand is not labelled BetMalawi");
  ok("the page and the brand are named BetMalawi");
  if (!doc.querySelector(".mcard .teams")) fail("sportsbook match cards missing");
  ok("matches render as sportsbook cards");
  if (doc.querySelectorAll(".mcard .oddsrow").length < 1) fail("no odds rows on cards");
  const tabs = [...doc.querySelectorAll(".tabbar .tab")].map((t) => t.textContent.replace(/\d+$/, "").trim());
  if (!["Menu", "Sports", "Betslip", "My bets", "Account"].every((n) => tabs.some((t) => t.endsWith(n)))) fail("bottom nav wrong: " + tabs.join("|"));
  ok("bottom nav is Menu, Sports, Betslip, My bets, Account");
  if (!doc.querySelector(".bonusbar")) fail("win bonus bar missing");
  ok("win bonus bar shows");

  // --- 1UP and 2UP toggle adds markets
  const before1up = doc.querySelectorAll(".mcard .market").length;
  doc.querySelector("[data-toggleup]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const after1up = doc.querySelectorAll(".mcard .market").length;
  if (!(after1up > before1up)) fail("1UP and 2UP toggle added no markets");
  ok("1UP & 2UP toggle adds markets");
  doc.querySelector("[data-toggleup]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

  // --- search filters matches
  doc.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const box = doc.querySelector("#filterInput");
  if (!box) fail("search box did not open");
  const total = doc.querySelectorAll(".mcard").length;
  box.value = "zzzzqqq";
  box.dispatchEvent(new window.Event("input", { bubbles: true }));
  if (doc.querySelectorAll(".mcard").length !== 0) fail("search did not filter out non-matches");
  const box2 = doc.querySelector("#filterInput"); box2.value = "";
  box2.dispatchEvent(new window.Event("input", { bubbles: true }));
  if (doc.querySelectorAll(".mcard").length !== total) fail("clearing search did not restore matches");
  ok("search filters and restores matches");
  doc.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

  // --- betslip badge and menu
  doc.querySelectorAll(".odd")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (doc.querySelector("#slipBadge").hidden) fail("betslip badge did not show a pick");
  ok("betslip badge counts picks");
  doc.querySelector('[data-menu="open"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (doc.querySelector("#menuSheet").hidden) fail("menu did not open");
  ok("menu opens");
  doc.querySelector('[data-menu="close"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  doc.querySelector("#slipClear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

  const balanceBefore = Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  if (!(balanceBefore > 0)) fail("no starting balance");

  doc.querySelectorAll(".odd")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (doc.querySelector("#slipCount").textContent !== "1") fail("selection did not reach the slip");
  ok("adding a selection fills the bet slip");

  const stake = doc.querySelector("#slipStake");
  stake.value = "100";
  stake.dispatchEvent(new window.Event("input", { bubbles: true }));
  const sum = doc.querySelector("#slipSum").textContent;
  for (const needle of ["Odds", "Total stake", "Potential winnings", "Withholding tax (15%)", "Payout"]) {
    if (!sum.includes(needle)) fail("betslip summary is missing '" + needle + "': " + sum);
  }
  ok("betslip shows odds, stake, potential winnings, 15% tax and payout");
  const payoutNum = Number(doc.querySelector("#slipSum .total b").textContent.replace(/,/g, ""));
  if (!(payoutNum > 100)) fail("payout should exceed the stake for a winning single, got " + payoutNum);
  ok("payout is computed from the stake (" + payoutNum + " on a 100 stake)");

  doc.querySelector("#slipPlace").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  const balanceAfter = Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  if (balanceAfter !== Math.floor(balanceBefore - 100)) fail(`balance did not fall by the stake (${balanceBefore} -> ${balanceAfter})`);
  ok("placing a bet deducts the stake from the balance");

  doc.querySelector('[data-tab="bets"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (!doc.body.textContent.includes("Single")) fail("bet did not appear in My Bets");
  ok("the bet appears in My Bets");

  doc.querySelector('[data-tab="wallet"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (!doc.body.textContent.includes("Points only")) fail("wallet missing points notice");
  ok("wallet shows the points-only notice");

  doc.querySelector('[data-tab="casino"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const tiles = doc.querySelectorAll(".ctile");
  if (tiles.length < 9) fail("casino lobby should list 9 games, saw " + tiles.length);
  ok("casino lobby lists " + tiles.length + " game tiles");
  const names = [...tiles].map((t) => t.querySelector(".cname").textContent);
  for (const n of ["Aviator", "JetX", "Air Ace", "Navigator", "Fury Flight", "Chicken Route", "Multi Hot 5", "Casino Island"]) {
    if (!names.some((x) => x.includes(n))) fail("lobby is missing " + n);
  }
  ok("lobby has Aviator, JetX, Air Ace, Navigator, Fury Flight, Chicken Route and the slots");
  if (!doc.querySelector(".cchips .cchip")) fail("category chips missing");
  ok("category chips show");

  console.log("ALL CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
