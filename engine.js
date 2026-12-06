/* BetMalawi betting rules, kept apart from the page so each one can be tested on its own.
   Every rule here follows what betPawa Malawi publishes, with points instead of money. */
"use strict";
(function (root) {
  const RULES = {
    START_POINTS: 1000,          // every player starts each hour with this many points
    RESET_MS: 60 * 60 * 1000,    // and the balance goes back to it every hour
    MIN_STAKE: 1,                // betPawa: "What's the smallest bet I can place? MWK 1"
    TAX_RATE: 0.15,              // betPawa shows "Withholding Tax 15%" on the winnings
    BONUS_MIN_LEGS: 3,           // Win Bonus: multibets of 3 or more legs only
    BONUS_MIN_ODDS: 1.2,         // each leg must be 1.20 or higher to count
    BONUS_MAX_PCT: 1250,         // "up to 1250% at 60 legs"
    BONUS_MAX_LEGS: 60,
    MAX_LEGS: 60,
  };

  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

  /* ---- Win Bonus -------------------------------------------------------
     betPawa: "calculated per bet with no fixed tables", growing with the legs up to
     1250% at 60 legs. Only legs at 1.20 or higher count, and only 3 or more of them.
     Their curve is not published, so this one is smooth and hits the two published
     ends: nothing below 3 qualifying legs, and exactly 1250% at 60. */
  function qualifyingLegs(legs) {
    return legs.filter((l) => Number(l.odds) >= RULES.BONUS_MIN_ODDS).length;
  }
  function bonusPercent(legs) {
    const n = Math.min(qualifyingLegs(legs), RULES.BONUS_MAX_LEGS);
    if (n < RULES.BONUS_MIN_LEGS) return 0;
    const t = (n - RULES.BONUS_MIN_LEGS + 1) / (RULES.BONUS_MAX_LEGS - RULES.BONUS_MIN_LEGS + 1);
    // eased so the first few legs add a modest bonus and the long slips add a lot
    const pct = RULES.BONUS_MAX_PCT * Math.pow(t, 1.55);
    return Math.min(RULES.BONUS_MAX_PCT, Math.max(1, Math.round(pct * 10) / 10));
  }

  /* ---- price a slip ----------------------------------------------------
     Returns what the betslip shows: odds, potential winnings, bonus, tax, payout.
     betPawa's own example: stake 1 at odds 5.60 -> winnings 4.60, tax 0.69, payout 4.91. */
  function priceSlip(legs, stake, mode) {
    stake = Number(stake) || 0;
    if (!legs.length || stake <= 0) {
      return { odds: 0, stake: 0, winnings: 0, bonusPct: 0, bonus: 0, tax: 0, payout: 0, count: 0 };
    }
    const single = mode === "singles";
    const odds = single ? null : legs.reduce((a, l) => a * Number(l.odds), 1);
    if (single) {
      // each single is its own bet: sum them for the totals the slip shows
      let winnings = 0, tax = 0, payout = 0;
      legs.forEach((l) => {
        const w = stake * Number(l.odds) - stake;
        winnings += w; tax += Math.max(0, w) * RULES.TAX_RATE;
        payout += stake + w - Math.max(0, w) * RULES.TAX_RATE;
      });
      return {
        odds: legs.length === 1 ? Number(legs[0].odds) : 0, stake: stake * legs.length,
        winnings: round2(winnings), bonusPct: 0, bonus: 0, tax: round2(tax), payout: round2(payout), count: legs.length,
      };
    }
    const gross = stake * odds;
    const winnings = gross - stake;
    const pct = legs.length >= RULES.BONUS_MIN_LEGS ? bonusPercent(legs) : 0;
    const bonus = winnings * (pct / 100);
    const taxable = winnings + bonus;
    const tax = Math.max(0, taxable) * RULES.TAX_RATE;
    return {
      odds: round2(odds), stake, winnings: round2(winnings), bonusPct: pct, bonus: round2(bonus),
      tax: round2(tax), payout: round2(stake + taxable - tax), count: legs.length,
    };
  }

  /* ---- settle one leg --------------------------------------------------
     score = { home, away, final, maxHomeLead, maxAwayLead }
     1X2:      settled on the 90 minutes, only once the match is final.
     1X2 1UP:  wins the moment the backed side leads by 1 (early payout). Otherwise
               it follows the normal full-time result, so it can still lose.
     1X2 2UP:  wins the moment the backed side leads by 2. Same fallback.
     betPawa: "2UP won't negatively impact any bets you place on a different outcome",
     and the draw is not an early-payout outcome in either market. */
  function legOutcome(leg, score) {
    if (!score) return "pending";
    const { home, away, final } = score;
    const hLead = Math.max(score.maxHomeLead || 0, home - away);
    const aLead = Math.max(score.maxAwayLead || 0, away - home);
    const market = leg.market;
    const pick = leg.pick;

    if (market === "1X2 1UP" || market === "1X2 2UP") {
      const need = market === "1X2 1UP" ? 1 : 2;
      if (pick === "Home" && hLead >= need) return "won";
      if (pick === "Away" && aLead >= need) return "won";
      if (!final) return "pending";
      const result = home > away ? "Home" : home === away ? "Draw" : "Away";
      return result === pick ? "won" : "lost";
    }
    if (!final) return "pending";
    if (market === "1X2") {
      const result = home > away ? "Home" : home === away ? "Draw" : "Away";
      return result === pick ? "won" : "lost";
    }
    // the goals total carries its own line, because real markets use 2.5 or 3.5 and others
    const total = market.match(/^Over\s*\/\s*Under\s*(\d+(?:\.\d+)?)/);
    if (total) {
      const line = Number(total[1]);
      const isOver = home + away > line;
      return pick === (isOver ? "Over " + line : "Under " + line) ? "won" : "lost";
    }
    if (market === "Both Teams To Score") {
      const yes = home > 0 && away > 0;
      return (yes ? "Yes" : "No") === pick ? "won" : "lost";
    }
    if (market === "Double Chance") {
      const r = home > away ? "1" : home === away ? "X" : "2";
      return pick.includes(r) ? "won" : "lost";
    }
    return "pending";
  }

  /* ---- settle a whole bet ---------------------------------------------
     Returns { status, payout, bonusPaid } or null while it is still undecided.
     A multi pays only when every leg has won. A lost leg ends it at once. */
  function settleBet(bet, scoreFor) {
    const outcomes = bet.legs.map((l) => legOutcome(l, scoreFor(l)));
    if (outcomes.some((o) => o === "lost")) return { status: "lost", payout: 0, bonusPaid: 0, outcomes };
    if (outcomes.some((o) => o === "pending")) return null;
    const live = bet.legs.filter((_, i) => outcomes[i] !== "void");
    if (!live.length) return { status: "void", payout: bet.stake, bonusPaid: 0, outcomes };
    const priced = priceSlip(live, bet.stake, live.length === 1 ? "singles" : "multi");
    return { status: "won", payout: priced.payout, bonusPaid: priced.bonus, outcomes };
  }

  /* ---- cash out --------------------------------------------------------
     betPawa offers it while the match is on, and the amount moves with the live odds.
     Here it is a fair share of the potential payout, shaved by a margin, and it
     is only offered while no leg has lost and at least one is still undecided. */
  function cashoutOffer(bet, outcomes, marginPct) {
    if (bet.status !== "open") return 0;
    if (outcomes.some((o) => o === "lost")) return 0;
    const open = outcomes.filter((o) => o === "pending").length;
    if (!open) return 0;
    const won = outcomes.filter((o) => o === "won").length;
    const progress = (won + 0.5 * open * 0.6) / outcomes.length;
    const full = priceSlip(bet.legs, bet.stake, bet.legs.length === 1 ? "singles" : "multi").payout;
    const fair = bet.stake + (full - bet.stake) * progress;
    return Math.max(0.01, round2(fair * (1 - (marginPct || 8) / 100)));
  }

  /* ---- hourly points reset --------------------------------------------
     The balance returns to the starting points at the top of each hour, counted from
     the player's first visit, and a countdown shows how long is left. */
  function resetState(now, lastResetAt) {
    const since = now - lastResetAt;
    const due = since >= RULES.RESET_MS;
    const missed = due ? Math.floor(since / RULES.RESET_MS) : 0;
    const nextAt = lastResetAt + (missed + 1) * RULES.RESET_MS;
    return { due, missed, nextAt, remainingMs: Math.max(0, nextAt - now),
             newLastResetAt: due ? lastResetAt + missed * RULES.RESET_MS : lastResetAt };
  }
  function countdown(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }


  /* ---- pricing the early payout markets --------------------------------
     Fitted to betPawa's own prices (four real 1X2 / 1UP / 2UP rows), so these are close
     approximations of theirs, not their model. A side with full time chance p:
       2UP is almost the same as full time, a little shorter:   p2 = p + 0.0305 * p^1.9
       1UP pays on any one goal lead, so it is much shorter:    p1 = p + 2.184 * p^1.18 * (1-p)^2.55
     Both stay between p and 1, and the draw price is unchanged, as on betPawa.     */
  function earlyChance(p, market) {
    p = Math.min(0.995, Math.max(0.005, p));
    const two = Math.min(0.995, p + 0.0305 * Math.pow(p, 1.9));
    if (market === "2UP") return two;
    // 1UP is easier to win than 2UP (any one goal lead counts), so it can never be less
    // likely. The two fitted curves cross for very short favourites, so this is enforced.
    const one = Math.min(0.995, p + 2.184 * Math.pow(p, 1.18) * Math.pow(1 - p, 2.55));
    return Math.max(one, two);
  }
  // full time odds -> the odds for the same side in 1UP or 2UP, never below 1.01
  function earlyOdds(fullOdds, market) {
    const p = 1 / Number(fullOdds);
    return Math.max(1.01, round2(1 / earlyChance(p, market)));
  }

  const api = { earlyChance, earlyOdds, RULES, round2, qualifyingLegs, bonusPercent, priceSlip, legOutcome, settleBet,
                cashoutOffer, resetState, countdown };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WbEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
