/* Biggest lead each side held at any point, rebuilt from a match's goal timeline.
   1UP and 2UP need this: "your team led by 2 at any time" cannot be known from the final
   score alone (a side can lead 2-0 and lose 2-4).
   ESPN labels a goal with the team that GETS it, including own goals, so no flipping is needed.
   Checked against a real match: Coventry 3-2 Crystal Palace, whose 85' own goal is Coventry's. */
"use strict";
(function (root) {
  function leadsFromGoals(goals, homeId, awayId) {
    let h = 0, a = 0, maxH = 0, maxA = 0;
    const order = (goals || []).slice().sort((x, y) => (x.minute || 0) - (y.minute || 0) || (x.seq || 0) - (y.seq || 0));
    order.forEach((g) => {
      if (String(g.team) === String(homeId)) h++;
      else if (String(g.team) === String(awayId)) a++;
      maxH = Math.max(maxH, h - a);
      maxA = Math.max(maxA, a - h);
    });
    return { home: h, away: a, maxHomeLead: maxH, maxAwayLead: maxA };
  }
  // "45'+1'" -> 45.01, "90'+3'" -> 90.03, "85'" -> 85
  function minuteOf(display) {
    const m = String(display || "").match(/(\d+)'?(?:\s*\+\s*(\d+))?/);
    return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0) : 0;
  }
  function goalsFromEspn(competition) {
    return (competition.details || []).filter((d) => d.scoringPlay).map((d, i) => ({
      minute: minuteOf(d.clock && d.clock.displayValue), seq: i, team: d.team && d.team.id,
    }));
  }
  const api = { leadsFromGoals, minuteOf, goalsFromEspn };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WbLeads = api;
})(typeof window !== "undefined" ? window : globalThis);
