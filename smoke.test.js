/* A real smoke test: load the page in a DOM and use it like a person would. */
const { JSDOM } = require("jsdom");
const path = require("path");

(async () => {
  const dom = await JSDOM.fromURL("http://127.0.0.1:8123/index.html", {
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

  if (!doc.querySelector(".odd")) fail("no odds rendered");
  ok("fixtures and odds rendered");

  const balanceBefore = Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  if (!(balanceBefore > 0)) fail("no starting balance");

  doc.querySelectorAll(".odd")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (doc.querySelector("#slipCount").textContent !== "1") fail("selection did not reach the slip");
  ok("adding a selection fills the bet slip");

  const stake = doc.querySelector("#slipStake");
  stake.value = "100";
  stake.dispatchEvent(new window.Event("change", { bubbles: true }));
  const potential = Number(doc.querySelector("#slipReturn").textContent.replace(/,/g, ""));
  if (!(potential > 100)) fail("potential return not computed");
  ok("stake and potential return compute");

  doc.querySelector("#slipPlace").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  const balanceAfter = Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  if (balanceAfter !== balanceBefore - 100) fail(`balance did not fall by the stake (${balanceBefore} -> ${balanceAfter})`);
  ok("placing a bet deducts the stake from the balance");

  doc.querySelector('[data-tab="bets"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (!doc.body.textContent.includes("Single")) fail("bet did not appear in My Bets");
  ok("the bet appears in My Bets");

  doc.querySelector('[data-tab="wallet"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (!doc.body.textContent.includes("Points only")) fail("wallet missing points notice");
  ok("wallet shows the points-only notice");

  doc.querySelector('[data-tab="casino"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  doc.querySelector('[data-game="dice"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  if (!doc.querySelector("#dicePlay")) fail("dice game did not open");
  ok("casino dice opens");

  const before = Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  doc.querySelector("#dicePlay").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 600));
  const after = Number(doc.querySelector("#balanceValue").textContent.replace(/,/g, ""));
  if (after === before) fail("dice round did not change the balance");
  ok(`dice round settled (${before} -> ${after})`);

  console.log("ALL CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
