# BetMalawi

BetMalawi is a points-only football betting app with casino games, built as a single-page web app.
It runs entirely in the browser: no server, no account, no database, no real money.

## What it does

* Today's football fixtures, priced in 1X2 and Over/Under 2.5 markets
* Bet slip with singles and accumulators, live stake and potential return
* My Bets, with automatic settlement once a match has a final score
* Casino: Dice, Wheel and Crash, each provably fair from a seed and a counter
* Wallet: points balance, an append-only activity ledger, a daily stake cap and self-exclusion breaks

## Honesty rules built in

Points have no cash value and cannot be bought or withdrawn. Every wallet screen says so.
Nothing here connects to a payment provider, so it cannot take real money.

## Install it like an app

Open the link in Chrome on Android, tap the menu, then *Add to Home screen* (or *Install app*).
It opens full screen with the BetMalawi icon and keeps working offline for everything except
fresh fixtures.

## Files

* `index.html` - the shell and tab bar
* `styles.css` - the dark betting-app styling
* `app.js` - all logic: fixtures, pricing, bets, settlement, casino, wallet
* `manifest.webmanifest`, `sw.js` and `icon-*.png` - install support and the BetMalawi icon
* `smoke.test.js` - a DOM test that uses the app like a person would

## Run it locally

```bash
python3 -m http.server 8123
# then open http://127.0.0.1:8123
```

## Test it

```bash
npm install jsdom
node smoke.test.js
```

## Fixtures

Today's matches come from TheSportsDB's free public endpoint. If that is unreachable,
the app falls back to a small local card so the screen is never empty.
