/* Wb - a points-only football and casino betting app.
   Everything lives on the device: no server, no accounts, no real money. */
"use strict";

const STORE_KEY = "pointbet.v1";
const START_BALANCE = 5000;
const MIN_STAKE = 10;

const state = {
  balance: START_BALANCE,
  ledger: [],
  bets: [],
  slip: [],
  slipType: "singles",
  stake: 100,
  fixtures: [],
  tab: "football",
  showUp: false,
  filter: "",
  showSearch: false,
  betsFilter: "open",
  seed: "",
  nonce: 0,
  limits: { dailyStake: 0, dailyCap: 0, selfExcludeUntil: 0 },
  casino: { game: null, busy: false },
};

const $ = (sel) => document.querySelector(sel);
const money = (n) => Number(n || 0).toLocaleString("en-US");
const now = () => Date.now();

/* ---------------------------------------------------------------- storage */
function save() {
  const { balance, ledger, bets, seed, nonce, limits } = state;
  localStorage.setItem(STORE_KEY, JSON.stringify({ balance, ledger, bets, seed, nonce, limits }));
}
function load() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch { raw = null; }
  if (raw) {
    Object.assign(state, {
      balance: Number(raw.balance) || 0,
      ledger: raw.ledger || [],
      bets: raw.bets || [],
      seed: raw.seed || "",
      nonce: Number(raw.nonce) || 0,
      limits: Object.assign({ dailyStake: 0, dailyCap: 0, selfExcludeUntil: 0 }, raw.limits || {}),
    });
  }
  if (!state.seed) state.seed = randomHex(32);
  if (!state.ledger.length) {
    state.ledger.push({ at: now(), type: "welcome", amount: START_BALANCE, note: "Welcome bonus" });
    save();
  }
}

/* ------------------------------------------------------------- utilities */
function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* SHA-256 in plain JavaScript. crypto.subtle only exists in a secure context, and
   the casino must keep working when the page is opened from a file or plain http. */
function sha256HexSync(ascii) {
  const rr = (v, a) => (v >>> a) | (v << (32 - a));
  const maxWord = Math.pow(2, 32);
  let result = "";
  const words = [];
  const asciiBitLength = ascii.length * 8;
  let hash = (sha256HexSync.h = sha256HexSync.h || []);
  let k = (sha256HexSync.k = sha256HexSync.k || []);
  let primeCounter = k.length;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  let str = ascii + "\x80";
  while (str.length % 64 - 56) str += "\x00";
  for (let i = 0; i < str.length; i++) {
    const j = str.charCodeAt(i);
    if (j >> 8) return "";
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] +
               (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
      const temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

async function sha256(text) {
  if (typeof crypto !== "undefined" && crypto.subtle && crypto.subtle.digest) {
    try {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch { /* fall through to the plain JavaScript version */ }
  }
  return sha256HexSync(text);
}

async function sha256_unused(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/* A number in [0,1) derived from the seed and nonce, so every round can be checked. */
async function fairNumber(seed, nonce) {
  const hex = await sha256(`${seed}:${nonce}`);
  return parseInt(hex.slice(0, 13), 16) / 2 ** 52;
}
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2200);
}
function credit(amount, type, note) {
  state.balance = Math.round((state.balance + amount) * 100) / 100;
  state.ledger.unshift({ at: now(), type, amount, note });
  save();
  paintBalance();
}
function debit(amount, type, note) {
  credit(-amount, type, note);
}
function paintBadgeSafe() {
  if (typeof paintBadge === "function") paintBadge();
}

function paintBalance() {
  $("#balanceValue").textContent = money(Math.floor(state.balance));
}
function todayKey() { return new Date().toISOString().slice(0, 10); }
function lockedOut() {
  return state.limits.selfExcludeUntil > now();
}

/* -------------------------------------------------------------- fixtures */
/* Real fixtures for today come from TheSportsDB's free test key. If that fails,
   a small local card keeps the app usable instead of showing an empty screen. */
const FALLBACK = [
  { league: "Premier League", country: "England", home: "Everton", away: "Liverpool", kick: "14:00" },
  { league: "Premier League", country: "England", home: "Brighton & Hove Albion", away: "Newcastle United", kick: "16:05" },
  { league: "Premier League", country: "England", home: "Arsenal", away: "Chelsea", kick: "17:30" },
  { league: "La Liga", country: "Spain", home: "Real Madrid", away: "Sevilla", kick: "18:15" },
  { league: "La Liga", country: "Spain", home: "Barcelona", away: "Valencia", kick: "21:00" },
  { league: "Serie A", country: "Italy", home: "Inter", away: "Roma", kick: "19:45" },
  { league: "Bundesliga", country: "Germany", home: "Bayern Munich", away: "Borussia Dortmund", kick: "16:30" },
  { league: "Ligue 1", country: "France", home: "PSG", away: "Lyon", kick: "20:45" },
];

/* ESPN's public scoreboards need no key and carry real scores. TheSportsDB is the
   second source, the built-in card is the last resort so the screen is never empty. */
const ESPN_LEAGUES = [
  ["eng.1", "Premier League", "England"],
  ["esp.1", "La Liga", "Spain"],
  ["ita.1", "Serie A", "Italy"],
  ["ger.1", "Bundesliga", "Germany"],
  ["fra.1", "Ligue 1", "France"],
  ["uefa.champions", "Champions League", "Europe"],
  ["uefa.europa", "Europa League", "Europe"],
  ["eng.2", "Championship", "England"],
  ["ned.1", "Eredivisie", "Netherlands"],
  ["por.1", "Primeira Liga", "Portugal"],
];

function kickLabel(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "--:--";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    .replace(" AM", " am").replace(" PM", " pm");
}
function dayLabel(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "numeric" });
}

async function fromEspn(day) {
  const compact = day.replace(/-/g, "");
  const calls = ESPN_LEAGUES.map(async ([slug, league, country]) => {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${compact}`,
      { cache: "no-store" });
    if (!res.ok) throw new Error("espn " + res.status);
    const data = await res.json();
    return (data.events || []).map((e) => {
      const comp = (e.competitions || [])[0] || {};
      const teams = comp.competitors || [];
      const home = teams.find((t) => t.homeAway === "home") || teams[0];
      const away = teams.find((t) => t.homeAway === "away") || teams[1];
      if (!home || !away) return null;
      const st = (e.status && e.status.type) || {};
      const started = st.state === "in" || st.state === "post";
      return {
        id: "espn-" + e.id,
        league, country,
        home: home.team.displayName,
        away: away.team.displayName,
        iso: e.date,
        kick: kickLabel(e.date),
        date: dayLabel(e.date),
        status: st.state === "in" ? "Live" : st.state === "post" ? "Finished" : "Scheduled",
        // only a finished match settles bets; a live score must not settle anything
        homeScore: st.state === "post" && started ? Number(home.score) : null,
        awayScore: st.state === "post" && started ? Number(away.score) : null,
        liveScore: st.state === "in" ? `${home.score}-${away.score}` : "",
      };
    }).filter(Boolean);
  });
  const settled = await Promise.allSettled(calls);
  const list = settled.filter((r) => r.status === "fulfilled").flatMap((r) => r.value);
  if (!settled.some((r) => r.status === "fulfilled")) throw new Error("espn unreachable");
  return list;
}

async function fromSportsDb(day) {
  const res = await fetch(
    `https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=${day}&s=Soccer`, { cache: "no-store" });
  if (!res.ok) throw new Error("sportsdb " + res.status);
  const data = await res.json();
  return (data.events || []).slice(0, 40).map((e) => ({
    id: "sdb-" + e.idEvent,
    league: e.strLeague || "Football",
    country: e.strCountry || "",
    home: e.strHomeTeam, away: e.strAwayTeam,
    kick: (e.strTime || "").slice(0, 5) || "--:--",
    date: "",
    status: e.strStatus || "Scheduled",
    homeScore: /ft|finished/i.test(e.strStatus || "") && e.intHomeScore !== null ? Number(e.intHomeScore) : null,
    awayScore: /ft|finished/i.test(e.strStatus || "") && e.intAwayScore !== null ? Number(e.intAwayScore) : null,
    liveScore: "",
  }));
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}
/* Prices 1X2 from a stable team rating, then applies a book overround so the
   margins behave like a real bookmaker. */
function priceMatch(home, away) {
  const hr = hashStr(home) % 1000, ar = hashStr(away) % 1000;
  const edge = 60 + (hr - ar) / 20;
  let pHome = 1 / (1 + Math.pow(10, -edge / 400));
  let pDraw = 0.26, pAway = 1 - pHome - pDraw;
  if (pAway < 0.08) { pAway = 0.08; pDraw = 1 - pHome - pAway; }
  const over = 1.06;
  return {
    home: +(1 / (pHome / over)).toFixed(2),
    draw: +(1 / (pDraw / over)).toFixed(2),
    away: +(1 / (pAway / over)).toFixed(2),
    over25: +(1.88 + (hashStr(home + away) % 12) / 100).toFixed(2),
    under25: +(1.88 + (hashStr(away + home) % 12) / 100).toFixed(2),
  };
}

const FIXTURE_CACHE = "wb.fixtures.v2.";   // v2: older builds cached a seed list under another key
const FIXTURE_TTL_MS = 10 * 60 * 1000;     // refetch after ten minutes so scores stay fresh
function fixtureKey() { return FIXTURE_CACHE + todayKey(); }
// drop any entry left behind by an earlier build
(function dropOldFixtureCaches() {
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("pointbet.fixtures.")).forEach((k) => sessionStorage.removeItem(k));
  } catch {}
})();

async function loadFixtures() {
  const day = todayKey();
  try {
    const cached = JSON.parse(sessionStorage.getItem(fixtureKey()) || "null");
    if (cached && Date.now() - cached.at < FIXTURE_TTL_MS && cached.list && cached.list.length) {
      state.fixtures = cached.list; state.fixtureSource = cached.source; return;
    }
  } catch {}
  let list = [];
  let source = "";
  try { list = await fromEspn(day); source = "espn"; } catch { list = []; }
  if (!list.length) {
    try { list = await fromSportsDb(day); source = "sportsdb"; } catch { list = []; }
  }
  if (!list.length) {
    source = "seed";
    list = FALLBACK.map((f, i) => ({
      ...f, id: "fallback-" + i, status: "Scheduled", date: dayLabel(new Date().toISOString()),
      homeScore: null, awayScore: null, liveScore: "",
    }));
  }
  list.sort((a, b) => String(a.iso || a.kick).localeCompare(String(b.iso || b.kick)));
  state.fixtures = list;
  state.fixtureSource = source;
  // a feed that returned something is cached for the session; the seed card is not,
  // so a flaky connection retries on the next open instead of sticking with it
  if (source !== "seed") {
    try { sessionStorage.setItem(fixtureKey(), JSON.stringify({ at: Date.now(), source, list })); } catch {}
  }
}

/* ------------------------------------------------------------- bet slip */
function toggleSelection(sel) {
  const i = state.slip.findIndex((s) => s.key === sel.key);
  if (i >= 0) state.slip.splice(i, 1); else state.slip.push(sel);
  paintSlip();
  paintView();
}
function slipStakeTotal() {
  const stake = Math.max(MIN_STAKE, Number(state.stake) || 0);
  return state.slipType === "singles" ? stake * state.slip.length : stake;
}
function slipReturn() {
  const stake = Math.max(MIN_STAKE, Number(state.stake) || 0);
  if (!state.slip.length) return 0;
  if (state.slipType === "singles") {
    return state.slip.reduce((sum, s) => sum + stake * s.odds, 0);
  }
  return stake * state.slip.reduce((acc, s) => acc * s.odds, 1);
}
function paintSlip() {
  const sheet = $("#betSlip");
  const has = state.slip.length > 0;
  sheet.hidden = !has;
  if (typeof paintBadge === "function") paintBadge();
  $("#slipCount").textContent = state.slip.length;
  $("#slipType").textContent = state.slipType === "singles" ? "Singles" : "Accumulator";
  $("#slipStake").value = state.stake;
  $("#slipReturn").textContent = money(Math.floor(slipReturn()));
  const body = $("#slipBody");
  body.innerHTML = state.slip.map((s) => `
    <div class="leg">
      <div>
        <div>${s.pick} <span class="muted small">${s.market}</span></div>
        <div class="muted small">${s.home} v ${s.away}</div>
      </div>
      <div style="text-align:right">
        <b style="color:var(--accent)">${s.odds.toFixed(2)}</b>
        <div><button class="x" data-remove="${s.key}">remove</button></div>
      </div>
    </div>`).join("");
  $("#slipPlace").disabled = !has || lockedOut();
}

function placeBet() {
  if (lockedOut()) { toast("Betting is paused while your break is active."); return; }
  const stake = Math.max(MIN_STAKE, Number(state.stake) || 0);
  const total = slipStakeTotal();
  if (total > state.balance) { toast("Not enough points. Top up in Wallet."); return; }
  if (state.limits.dailyCap && state.limits.dailyStake + total > state.limits.dailyCap) {
    toast("That would pass your daily stake limit."); return;
  }
  const legs = state.slip.map((s) => ({ ...s, status: "open" }));
  if (state.slipType === "singles") {
    legs.forEach((leg) => {
      state.bets.unshift({
        id: randomHex(6), at: now(), type: "Single", stake, odds: leg.odds,
        potential: +(stake * leg.odds).toFixed(2), status: "open", legs: [leg],
      });
    });
  } else {
    const odds = legs.reduce((acc, l) => acc * l.odds, 1);
    state.bets.unshift({
      id: randomHex(6), at: now(), type: legs.length > 1 ? `${legs.length}-fold` : "Single",
      stake, odds: +odds.toFixed(2), potential: +(stake * odds).toFixed(2), status: "open", legs,
    });
  }
  state.limits.dailyStake += total;
  debit(total, "stake", state.slipType === "singles" ? `${state.slip.length} single(s)` : "Accumulator");
  state.slip = [];
  save();
  paintSlip();
  paintView();
  toast("Bet placed. Good luck.");
}

/* ------------------------------------------------------------ settlement */
/* A bet settles when every leg has a final score. Results come from the same
   fixture feed the odds came from, so nothing is invented. */
function settleBets() {
  let changed = false;
  state.bets.forEach((bet) => {
    if (bet.status !== "open") return;
    const outcomes = bet.legs.map((leg) => legOutcome(leg));
    if (outcomes.some((o) => o === "pending")) return;
    const won = outcomes.every((o) => o === "won");
    const voided = outcomes.some((o) => o === "void");
    if (voided && !outcomes.every((o) => o === "void")) {
      bet.status = "void";
      credit(bet.stake, "refund", "Void bet refund");
    } else if (won) {
      bet.status = "won";
      credit(bet.potential, "win", `${bet.type} won`);
    } else {
      bet.status = "lost";
    }
    changed = true;
  });
  if (changed) save();
}
function legOutcome(leg) {
  const f = state.fixtures.find((x) => x.id === leg.fixtureId);
  if (!f) return "pending";
  if (f.homeScore === null || f.homeScore === undefined || f.awayScore === null || f.awayScore === undefined) {
    return "pending";
  }
  const h = f.homeScore, a = f.awayScore;
  if (leg.market === "1X2") {
    const result = h > a ? "Home" : h === a ? "Draw" : "Away";
    return result === leg.pick ? "won" : "lost";
  }
  if (leg.market === "1X2 1UP" || leg.market === "1X2 2UP") {
    const want = leg.market === "1X2 1UP" ? 1 : 2;
    const margin = leg.pick === "Home" ? h - a : a - h;
    return margin === want ? "won" : "lost";
  }
  if (leg.market === "Over/Under 2.5") {
    const over = h + a > 2.5;
    const result = over ? "Over 2.5" : "Under 2.5";
    return result === leg.pick ? "won" : "lost";
  }
  return "pending";
}

/* --------------------------------------------------------------- casino */
async function casinoRound(game, stake, opts = {}) {
  if (lockedOut()) { toast("Casino is paused while your break is active."); return null; }
  stake = Math.max(MIN_STAKE, Number(stake) || 0);
  if (stake > state.balance) { toast("Not enough points."); return null; }
  if (state.limits.dailyCap && state.limits.dailyStake + stake > state.limits.dailyCap) {
    toast("That would pass your daily stake limit."); return null;
  }
  state.nonce += 1;
  const nonce = state.nonce;
  const r = await fairNumber(state.seed, nonce);
  debit(stake, "casino", `${game} stake`);
  state.limits.dailyStake += stake;
  save();
  return { r, nonce };
}

const GAMES = {
  dice: {
    title: "Dice",
    edge: "2% house edge",
    play(roll, stake, target, over) {
      const win = over ? roll > target : roll < target;
      const chance = over ? (100 - target) / 100 : target / 100;
      const payout = +(stake * (0.98 / chance)).toFixed(2);
      return { win, payout, detail: `Rolled ${roll.toFixed(2)}` };
    },
  },
  wheel: {
    title: "Wheel",
    edge: "4% house edge",
    play(roll, stake) {
      const segments = [
        { upTo: 0.5, mult: 0 }, { upTo: 0.7, mult: 1.2 }, { upTo: 0.85, mult: 1.6 },
        { upTo: 0.95, mult: 2.5 }, { upTo: 0.99, mult: 5 }, { upTo: 1, mult: 12 },
      ];
      const seg = segments.find((s) => roll < s.upTo) || segments[segments.length - 1];
      return { win: seg.mult > 0, payout: +(stake * seg.mult).toFixed(2), detail: `${seg.mult}x`, seg };
    },
  },
  crash: {
    title: "Crash",
    edge: "3% house edge",
    play(roll, stake) {
      const crashAt = Math.max(1, +(0.97 / Math.max(0.01, 1 - roll)).toFixed(2));
      return { crashAt, stake };
    },
  },
};

/* ----------------------------------------------------------------- views */
function paintView() {
  const view = $("#view");
  if (state.tab === "football") view.innerHTML = sportsView();
  if (state.tab === "live") view.innerHTML = liveView();
  if (state.tab === "bets") view.innerHTML = betsView();
  if (state.tab === "casino") {
    view.innerHTML = casinoView();
    if (state.casino.game) renderGameControls();
  }
  if (state.tab === "wallet") view.innerHTML = walletView();
  document.querySelectorAll(".tab,.subtab").forEach((t) =>
    t.classList.toggle("active", t.dataset.tab === state.tab));
  paintBadge();
}

function paintBadge() {
  const badge = $("#slipBadge");
  if (!badge) return;
  const n = state.slip.length;
  badge.hidden = n === 0;
  badge.textContent = n;
}

function sportsView() {
  const q = (state.filter || "").trim().toLowerCase();
  const list = state.fixtures.filter((f) => !q || `${f.home} ${f.away}`.toLowerCase().includes(q));
  const groups = {};
  list.forEach((f) => {
    const lg = f.league || "Football";
    (groups[lg] = groups[lg] || []).push(f);
  });
  const leagues = Object.keys(groups).sort();
  return `
    ${lockedOut() ? `<div class="card" style="border-color:rgba(255,93,108,.45)">
      <b>Your break is active.</b>
      <div class="muted small">Betting reopens when it ends. You can still browse.</div></div>` : ""}
    ${state.showSearch ? `<div class="searchbar">
      <input id="filterInput" placeholder="Search a team" value="${state.filter || ""}" autofocus /></div>` : ""}
    <div class="togglerow">
      <div class="tl">Show 1UP &amp; 2UP</div>
      <button class="switch ${state.showUp ? "on" : ""}" data-toggleup="1"
        aria-label="Show 1UP and 2UP markets"></button>
    </div>
    ${leagues.length
      ? leagues.map((lg) => `
        <div class="league-head"><b>${lg}</b><span>&middot; ${groups[lg].length}</span></div>
        ${groups[lg].map((f) => matchCard(f)).join("")}`).join("")
      : `<div class="empty">No matches match that search.</div>`}
    <div class="notice">Points only. No real money is staked, won or lost.</div>`;
}

function liveView() {
  const live = state.fixtures.filter((f) => f.liveScore || /^live$/i.test(f.status || ""));
  if (!live.length) {
    return `<div class="empty">No matches live right now.
      <div class="small muted" style="margin-top:6px">Today's fixtures are under SPORTS.</div></div>`;
  }
  return `<div class="league-head"><b>Live now</b><span class="live-dot"></span></div>`
    + live.map((f) => matchCard(f)).join("");
}

function matchCard(f) {
  const o = priceMatch(f.home, f.away);
  const has = f.homeScore !== null && f.homeScore !== undefined;
  const key = (pick, market) => `${f.id}|${market}|${pick}`;
  const on = (pick, market) => state.slip.some((s) => s.key === key(pick, market));
  const closed = has || /finished|live/i.test(f.status || "");
  const sel = (pick, market, price, label, flame) => `
    <button class="odd ${on(pick, market) ? "on" : ""}" ${closed ? "disabled" : ""}
      data-sel='${JSON.stringify({ key: key(pick, market), fixtureId: f.id, home: f.home, away: f.away, market, pick, odds: price })}'>
      <span class="lbl">${label}${flame ? ' <span class="flame">&#128293;</span>' : ""}</span>
      <b>${price.toFixed(2)}</b>
    </button>`;
  const shortest = Math.min(o.home, o.draw, o.away);
  const info = (title) => `<span class="info" title="${title}">i</span>`;
  const when = `${f.kick}${f.date ? " " + f.date : ""}`;
  const upRow = (market, mult, title) => `
    <div class="market">
      <div class="mhead">
        <div class="mname">${market} <span>| Full Time</span>${info(title)}</div>
      </div>
      <div class="oddsrow">
        ${sel("Home", market, +(o.home * mult).toFixed(2), "1")}
        <div class="arrowbtn" style="flex:1;opacity:.3">&mdash;</div>
        ${sel("Away", market, +(o.away * mult).toFixed(2), "2")}
        <button class="arrowbtn" data-action="more">&#8250;</button>
      </div>
    </div>`;
  return `
    <div class="mcard">
      <div class="mcard-top">
        <div class="when"><span>${when}</span><span class="chart">&#128200;</span></div>
        <div>${has ? `<span class="score">FT ${f.homeScore}-${f.awayScore}</span>`
          : f.liveScore ? `<span class="live">LIVE ${f.liveScore}</span>`
          : (f.status && /live/i.test(f.status) ? '<span class="live">LIVE</span>' : "")}</div>
      </div>
      <div class="teams"><span>${f.home}</span><span>${f.away}</span></div>
      <div class="crumb">Football${f.country ? " / " + f.country : ""} / ${f.league || "Today"}</div>
      <div class="market">
        <div class="mhead">
          <div class="mname">1X2 <span>| Full Time</span>${info("Home win, draw or away win after 90 minutes.")}</div>
        </div>
        <div class="oddsrow">
          ${sel("Home", "1X2", o.home, "1", o.home === shortest)}
          ${sel("Draw", "1X2", o.draw, "X", o.draw === shortest)}
          ${sel("Away", "1X2", o.away, "2", o.away === shortest)}
          <button class="arrowbtn" data-action="more">&#8250;</button>
        </div>
      </div>
      ${state.showUp ? upRow("1X2 1UP", 2.35, "Wins if the match is won by exactly one goal.") : ""}
      ${state.showUp ? upRow("1X2 2UP", 5.2, "Wins if the match is won by exactly two goals.") : ""}
      <div class="market">
        <div class="mhead">
          <div class="mname">Over / Under 2.5 <span>| Full Time</span>${info("Total goals in the match.")}</div>
        </div>
        <div class="oddsrow">
          ${sel("Over 2.5", "Over/Under 2.5", o.over25, "Over")}
          ${sel("Under 2.5", "Over/Under 2.5", o.under25, "Under")}
        </div>
      </div>
    </div>`;
}

function betsView() {
  const open = state.bets.filter((b) => b.status === "open");
  const done = state.bets.filter((b) => b.status !== "open");
  const list = state.betsFilter === "open" ? open : done;
  return `
    <h1>My bets</h1>
    <div class="tabs">
      <button class="${state.betsFilter === "open" ? "on" : ""}" data-bets="open">Open (${open.length})</button>
      <button class="${state.betsFilter === "done" ? "on" : ""}" data-bets="done">Settled (${done.length})</button>
    </div>
    ${list.length ? list.map((b) => betCard(b)).join("") : `<div class="card muted">No ${state.betsFilter === "open" ? "open" : "settled"} bets yet.</div>`}
  `;
}

function betCard(b) {
  const when = new Date(b.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `
    <div class="card">
      <div class="row">
        <div><b>${b.type}</b> <span class="muted small">${when}</span></div>
        <span class="badge ${b.status === "open" ? "open" : b.status === "won" ? "won" : "lost"}">${b.status.toUpperCase()}</span>
      </div>
      <div style="margin:8px 0">
        ${b.legs.map((l) => `
          <div class="leg">
            <div>${l.pick} <span class="muted small">${l.market}</span>
              <div class="muted small">${l.home} v ${l.away}</div></div>
            <div style="text-align:right"><b style="color:var(--accent)">${l.odds.toFixed(2)}</b></div>
          </div>`).join("")}
      </div>
      <div class="row small muted">
        <span>Stake <b style="color:var(--text)">${money(b.stake)}</b></span>
        <span>Odds <b style="color:var(--text)">${b.odds.toFixed(2)}</b></span>
        <span>Returns <b style="color:var(--accent)">${money(Math.floor(b.potential))}</b></span>
      </div>
    </div>`;
}

function casinoView() {
  if (state.casino.game) return gameView(state.casino.game);
  return `
    <h1>Casino</h1>
    <div class="muted small" style="margin-bottom:12px">Every round is provably fair: your seed, a counter, and a hash you can check.</div>
    ${["dice", "wheel", "crash"].map((g) => `
      <button class="game-card" data-game="${g}" style="width:100%;text-align:left">
        <div><b>${GAMES[g].title}</b><div class="muted small">${GAMES[g].edge}</div></div>
        <div class="muted">Play ›</div>
      </button>`).join("")}
    <div class="card">
      <div class="row"><span class="muted small">Your seed</span><button class="ghost" id="newSeed">New seed</button></div>
      <div class="seed" style="margin-top:6px">${state.seed}</div>
      <div class="muted small" style="margin-top:8px">Rounds played: ${state.nonce}</div>
    </div>
  `;
}

function gameView(game) {
  const g = GAMES[game];
  return `
    <div class="row" style="margin-bottom:10px">
      <h1 style="margin:0">${g.title}</h1>
      <button class="ghost" id="backCasino">‹ Lobby</button>
    </div>
    <div id="gameArea"></div>
    <div class="card" style="margin-top:12px">
      <label class="stake"><span>Stake</span>
        <input id="gameStake" type="number" inputmode="numeric" min="10" step="10" value="100" /></label>
      <div class="quick">
        <button data-gstake="50">50</button><button data-gstake="100">100</button>
        <button data-gstake="500">500</button><button data-gstake="1000">1k</button>
      </div>
      <div id="gameControls"></div>
    </div>
    <div class="card small muted">${g.edge}. Provably fair: result = SHA-256(seed:counter).</div>
  `;
}

/* ------------------------------------------------------------- rendering */
function renderGameControls() {
  const game = state.casino.game;
  const box = $("#gameControls");
  if (!box) return;
  if (game === "dice") {
    box.innerHTML = `
      <div class="dice" id="diceFace">—</div>
      <input class="range" id="diceTarget" type="range" min="2" max="98" value="50" />
      <div class="row small muted"><span>Roll under <b id="diceTargetLabel" style="color:var(--text)">50</b></span>
        <span id="diceChance">50% chance</span></div>
      <button class="primary" id="dicePlay" style="margin-top:10px">Roll</button>`;
    $("#diceTarget").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      $("#diceTargetLabel").textContent = v;
      $("#diceChance").textContent = `${v}% chance`;
    });
    $("#dicePlay").addEventListener("click", playDice);
  }
  if (game === "wheel") {
    box.innerHTML = `
      <div class="wheel-wrap"><div class="wheel" id="wheel"></div><div class="wheel-pin"></div></div>
      <div class="row small muted"><span id="wheelResult">Spin to play</span></div>
      <button class="primary" id="wheelPlay" style="margin-top:10px">Spin</button>`;
    $("#wheelPlay").addEventListener("click", playWheel);
  }
  if (game === "crash") {
    box.innerHTML = `
      <div class="crash" id="crashBox"><b id="crashMult">1.00x</b><span class="muted small" id="crashMsg">Place a stake and start</span></div>
      <div class="row" style="margin-top:10px;gap:8px">
        <button class="primary" id="crashStart">Start round</button>
        <button class="primary" id="crashCash" style="background:var(--panel2);color:var(--text);border:1px solid var(--line)">Cash out</button>
      </div>`;
    $("#crashStart").addEventListener("click", startCrash);
    $("#crashCash").addEventListener("click", cashOut);
  }
}

function walletView() {
  const l = state.limits;
  const breakLeft = l.selfExcludeUntil > now()
    ? Math.ceil((l.selfExcludeUntil - now()) / 3600000) : 0;
  return `
    <h1>Wallet</h1>
    <div class="card">
      <div class="muted small">Points balance</div>
      <div style="font-size:34px;font-weight:800;color:var(--accent)">${money(Math.floor(state.balance))}</div>
      <div class="muted small">Points only. They have no cash value and cannot be withdrawn.</div>
      <div class="quick" style="margin-top:10px">
        <button data-topup="500">+500</button><button data-topup="1000">+1k</button>
        <button data-topup="5000">+5k</button><button data-topup="10000">+10k</button>
      </div>
    </div>

    <h2>Limits and breaks</h2>
    <div class="card">
      <label class="stake"><span>Daily stake cap</span>
        <input id="capInput" type="number" inputmode="numeric" min="0" step="100" value="${l.dailyCap}" /></label>
      <div class="muted small" style="margin:6px 2px">Staked today: ${money(l.dailyStake)} pts${l.dailyCap ? ` of ${money(l.dailyCap)}` : ""}</div>
      <div class="quick" style="margin-top:8px">
        <button data-break="24">24h break</button>
        <button data-break="168">7 day break</button>
        <button data-break="0">Resume</button>
      </div>
      <div class="muted small">${breakLeft ? `Break active for about ${breakLeft} more hour(s).` : "No break active."}</div>
    </div>

    <h2>Activity</h2>
    <div class="card">
      ${state.ledger.slice(0, 30).map((t) => `
        <div class="leg">
          <div>${t.note}<div class="muted small">${new Date(t.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div></div>
          <div style="color:${t.amount >= 0 ? "var(--accent)" : "var(--danger)"};font-weight:700">
            ${t.amount >= 0 ? "+" : ""}${money(t.amount)}</div>
        </div>`).join("") || `<div class="muted">Nothing yet.</div>`}
    </div>
  `;
}

/* --------------------------------------------------------- casino actions */
async function playDice() {
  if (state.casino.busy) return;
  const stake = Number($("#gameStake").value) || 0;
  const target = Number($("#diceTarget").value) || 50;
  const round = await casinoRound("Dice", stake);
  if (!round) return;
  const roll = +(round.r * 100).toFixed(2);
  const out = GAMES.dice.play(roll, stake, target, false);
  $("#diceFace").textContent = roll.toFixed(0);
  if (out.win) credit(out.payout, "casino", `Dice won ${out.detail}`);
  save();
  toast(out.win ? `${out.detail} · won ${money(out.payout)} pts` : `${out.detail} · lost`);
  paintBalance();
}

async function playWheel() {
  if (state.casino.busy) return;
  const stake = Number($("#gameStake").value) || 0;
  const round = await casinoRound("Wheel", stake);
  if (!round) return;
  const out = GAMES.wheel.play(round.r, stake);
  state.casino.busy = true;
  const wheel = $("#wheel");
  const mults = [0, 1.2, 1.6, 2.5, 5, 12];
  const idx = mults.indexOf(out.seg.mult);
  const targetDeg = 360 * 5 + (360 - idx * 60) - 30;
  wheel.style.transform = `rotate(${targetDeg}deg)`;
  $("#wheelResult").textContent = "Spinning...";
  setTimeout(() => {
    state.casino.busy = false;
    $("#wheelResult").textContent = out.win ? `Landed ${out.detail} · won ${money(out.payout)} pts` : `Landed 0x · lost`;
    if (out.win) credit(out.payout, "casino", `Wheel ${out.detail}`);
    save();
    paintBalance();
  }, 3500);
}

let crashTimer = null;
async function startCrash() {
  if (state.casino.busy) return;
  const stake = Number($("#gameStake").value) || 0;
  const round = await casinoRound("Crash", stake);
  if (!round) return;
  const { crashAt } = GAMES.crash.play(round.r, stake);
  state.casino.busy = true;
  state.casino.crashAt = crashAt;
  state.casino.crashStake = stake;
  state.casino.cashoutAt = null;
  $("#crashBox").classList.remove("bust");
  $("#crashMsg").textContent = "Round live. Cash out before it bursts.";
  const started = now();
  clearInterval(crashTimer);
  crashTimer = setInterval(() => {
    const seconds = (now() - started) / 1000;
    const mult = Math.pow(1.06, seconds * 2.2);
    if (mult >= crashAt) {
      clearInterval(crashTimer);
      $("#crashMult").textContent = `${crashAt.toFixed(2)}x`;
      $("#crashBox").classList.add("bust");
      if (state.casino.cashoutAt) {
        const payout = +(state.casino.crashStake * state.casino.cashoutAt).toFixed(2);
        credit(payout, "casino", `Crash cashed out ${state.casino.cashoutAt.toFixed(2)}x`);
        $("#crashMsg").textContent = `Busted at ${crashAt.toFixed(2)}x · you banked ${money(payout)} pts`;
      } else {
        $("#crashMsg").textContent = `Busted at ${crashAt.toFixed(2)}x · lost`;
      }
      state.casino.busy = false;
      save();
      paintBalance();
      return;
    }
    $("#crashMult").textContent = `${mult.toFixed(2)}x`;
  }, 80);
}
function cashOut() {
  if (!state.casino.busy || state.casino.cashoutAt) return;
  const text = $("#crashMult").textContent.replace("x", "");
  state.casino.cashoutAt = Number(text) || 1;
  $("#crashMsg").textContent = `Cashed out at ${state.casino.cashoutAt.toFixed(2)}x`;
}

/* ---------------------------------------------------------------- wiring */
document.addEventListener("click", (e) => {
  const el = e.target.closest("button, [data-remove]");
  if (!el) return;

  if (el.dataset.menu) {
    const sheet = $("#menuSheet");
    sheet.hidden = el.dataset.menu !== "open";
    return;
  }
  if (el.dataset.slip) {
    if (!state.slip.length) { toast("Your betslip is empty. Tap any odds to add a pick."); return; }
    $("#betSlip").hidden = false;
    paintSlip();
    return;
  }
  if (el.dataset.toggleup) { state.showUp = !state.showUp; save(); paintView(); return; }
  if (el.dataset.action === "more") { toast("More markets for this match are coming next."); return; }
  if (el.dataset.action === "about") {
    toast("Points are for play only. They cannot be bought, sold or cashed out.");
    return;
  }
  if (el.dataset.tab) {
    state.tab = el.dataset.tab;
    $("#menuSheet").hidden = true;
    paintView();
    return;
  }
  if (el.dataset.sel) { toggleSelection(JSON.parse(el.dataset.sel)); return; }
  if (el.dataset.remove) {
    state.slip = state.slip.filter((s) => s.key !== el.dataset.remove);
    paintSlip(); paintView(); return;
  }
  if (el.id === "slipClose") { state.slip = []; paintSlip(); paintView(); return; }
  if (el.id === "slipClear") { state.slip = []; paintSlip(); paintView(); return; }
  if (el.id === "slipType") {
    state.slipType = state.slipType === "singles" ? "multi" : "singles"; paintSlip(); return;
  }
  if (el.id === "slipPlace") { placeBet(); return; }
  if (el.dataset.stake) { state.stake = Number(el.dataset.stake); paintSlip(); return; }
  if (el.dataset.bets) { state.betsFilter = el.dataset.bets; paintView(); return; }
  if (el.dataset.game) { state.casino.game = el.dataset.game; paintView(); return; }
  if (el.id === "backCasino") { state.casino.game = null; paintView(); return; }
  if (el.dataset.gstake) { $("#gameStake").value = el.dataset.gstake; return; }
  if (el.id === "newSeed") {
    state.seed = randomHex(32); state.nonce = 0; save(); paintView(); toast("New seed. Past rounds still verify."); return;
  }
  if (el.dataset.topup) {
    credit(Number(el.dataset.topup), "topup", "Points top-up");
    toast(`Added ${money(el.dataset.topup)} points`); paintView(); return;
  }
  if (el.dataset.break) {
    const hours = Number(el.dataset.break);
    state.limits.selfExcludeUntil = hours ? now() + hours * 3600000 : 0;
    save(); paintView();
    toast(hours ? `Break started for ${hours} hours.` : "Break ended."); return;
  }
  if (el.id === "searchBtn") {
    state.showSearch = !state.showSearch;
    paintView();
    const box = $("#filterInput");
    if (box) box.focus();
    return;
  }
  if (el.id === "helpBtn") {
    toast("Tap any odds to add it to your betslip. Everything here is points only.");
    return;
  }
  if (el.dataset.action === "refresh") {
    $("#menuSheet").hidden = true;
    sessionStorage.removeItem(fixtureKey());
    loadFixtures().then(() => { settleBets(); paintView(); toast("Fixtures refreshed"); });
    return;
  }
  if (el.id === "refreshFixtures") {
    sessionStorage.removeItem(fixtureKey());
    loadFixtures().then(() => { settleBets(); paintView(); toast("Fixtures refreshed"); });
    return;
  }
});

document.addEventListener("input", (e) => {
  if (e.target.id === "filterInput") {
    state.filter = e.target.value;
    const box = e.target;
    paintView();
    const again = $("#filterInput");
    if (again) { again.value = box.value; again.focus(); }
  }
});

document.addEventListener("change", (e) => {
  if (e.target.id === "slipStake") { state.stake = Number(e.target.value) || MIN_STAKE; paintSlip(); }
  if (e.target.id === "capInput") {
    state.limits.dailyCap = Number(e.target.value) || 0; save(); toast("Daily cap saved");
  }
});

/* ------------------------------------------------------------------ boot */
/* ---------------------------------------------------------- loading screen */
const SPLASH_MIN_MS = 1400;   // long enough to read, short enough not to annoy
const SPLASH_MAX_MS = 7000;   // a slow network must never trap anyone on it
const splash = {
  t0: Date.now(),
  done: false,
  step(pct, note) {
    const fill = document.getElementById("splashFill");
    const label = document.getElementById("splashNote");
    if (fill) fill.style.width = Math.min(100, pct) + "%";
    if (label && note) label.textContent = note;
  },
  finish() {
    if (splash.done) return;
    splash.done = true;
    const el = document.getElementById("splash");
    if (!el) return;
    splash.step(100, "Ready");
    const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - splash.t0));
    setTimeout(() => {
      el.classList.add("gone");
      setTimeout(() => el.remove(), 600);
    }, wait + 250);
  },
};
// a full-size background loads once the first paint is done
(() => {
  const img = new Image();
  img.onload = () => document.getElementById("splash") && document.getElementById("splash").classList.add("ready");
  img.src = "splash-bg.jpg";
})();
// whatever happens, the screen leaves
setTimeout(() => splash.finish(), SPLASH_MAX_MS);

async function boot() {
  try {
    splash.step(18, "Preparing everything for you...");
    load();
    paintBalance();
    splash.step(38, "Getting today's matches...");
    await loadFixtures();
    splash.step(78, "Setting your odds...");
    settleBets();
    paintView();
    paintSlip();
    setInterval(() => { settleBets(); }, 60000);
  } catch (err) {
    console.error("boot failed", err);
    try { paintView(); } catch {}
  } finally {
    splash.finish();
  }
}
boot();
