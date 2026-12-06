/* BetMalawi - a points-only football and casino betting app.
   Everything lives on the device: no server, no accounts, no real money. */
"use strict";

const STORE_KEY = "pointbet.v1";   // kept from the old name on purpose: changing it would wipe saved balances and bets
const START_BALANCE = (window.WbEngine ? WbEngine.RULES.START_POINTS : 1000);
const MIN_STAKE = 1;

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
  const { balance, ledger, bets, seed, nonce, limits, lastResetAt } = state;
  const casino = window.WbCasinoUI ? WbCasinoUI.dump() : undefined;
  localStorage.setItem(STORE_KEY, JSON.stringify({ balance, ledger, bets, seed, nonce, limits, lastResetAt, casinoUi: casino }));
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
      lastResetAt: Number(raw.lastResetAt) || 0,
    });
    if (window.WbCasinoUI && raw.casinoUi) WbCasinoUI.load(raw.casinoUi);
  }
  if (!state.lastResetAt) state.lastResetAt = now();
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
      const goals = window.WbLeads ? WbLeads.goalsFromEspn(comp) : [];
      const hs = Number(home.score) || 0, as = Number(away.score) || 0;
      // only trust the timeline when it accounts for every goal; otherwise fall back to the score
      const complete = started && goals.length === hs + as;
      const leads = complete ? WbLeads.leadsFromGoals(goals, home.team.id, away.team.id)
        : { maxHomeLead: Math.max(0, hs - as), maxAwayLead: Math.max(0, as - hs) };
      return {
        id: "espn-" + e.id,
        league, country,
        home: home.team.displayName,
        away: away.team.displayName,
        iso: e.date,
        kick: kickLabel(e.date),
        date: dayLabel(e.date),
        status: st.state === "in" ? "Live" : st.state === "post" ? "Finished" : "Scheduled",
        final: st.state === "post",
        // the running score and biggest leads feed 1UP and 2UP, which can win before full time
        liveHome: started ? hs : null, liveAway: started ? as : null,
        maxHomeLead: started ? leads.maxHomeLead : 0, maxAwayLead: started ? leads.maxAwayLead : 0,
        // only a finished match settles a normal bet
        homeScore: st.state === "post" ? hs : null,
        awayScore: st.state === "post" ? as : null,
        liveScore: st.state === "in" ? `${hs}-${as}` : "",
        // real prices when the feed has them, otherwise the app prices the match itself
        book: bookFromEspn(comp),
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

/* ESPN carries real bookmaker prices for most matches (American moneyline plus a goals total).
   Turning them into decimal odds makes every card a real market instead of a made up one. */
function americanToDecimal(v) {
  const n = Number(v);
  if (!isFinite(n) || n === 0) return null;
  const d = n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
  return d >= 1.01 ? +d.toFixed(2) : null;
}
function bookFromEspn(comp) {
  const list = (comp.odds || []).filter((o) => o && o.moneyline);
  const pick = list.find((o) => o.moneyline && o.moneyline.home && o.moneyline.home.close && o.moneyline.home.close.odds !== undefined)
    || list.find((o) => o.moneyline && o.moneyline.home && o.moneyline.home.open);
  if (!pick) return null;
  const ml = pick.moneyline;
  const side = (x) => americanToDecimal(x && x.close && x.close.odds !== undefined ? x.close.odds : x && x.open && x.open.odds);
  const home = side(ml.home), away = side(ml.away), draw = side(ml.draw);
  if (!home || !away || !draw) return null;
  let total = null;
  const t = pick.total;
  if (t && t.over && t.under) {
    const o = t.over.close && t.over.close.odds !== undefined ? t.over.close : t.over.open;
    const u = t.under.close && t.under.close.odds !== undefined ? t.under.close : t.under.open;
    const line = Number(String((o && o.line) || (u && u.line) || "").replace(/[ou]/i, ""));
    const over = americanToDecimal(o && o.odds), under = americanToDecimal(u && u.odds);
    if (isFinite(line) && line > 0 && over && under) total = { line, over, under };
  }
  return { home, draw, away, total };
}

// the odds for a fixture: the real bookmaker prices when available, the model otherwise
function oddsFor(f) {
  const model = priceMatch(f.home, f.away);
  if (f && f.book) {
    const b = f.book, t = b.total;
    return {
      home: b.home, draw: b.draw, away: b.away,
      line: t ? t.line : 2.5,
      over: t ? t.over : model.over25,
      under: t ? t.under : model.under25,
      real: true,
    };
  }
  return { home: model.home, draw: model.draw, away: model.away, line: 2.5, over: model.over25, under: model.under25, real: false };
}

const FIXTURE_CACHE = "wb.fixtures.v3.";   // v3: the fixture shape gained real prices, so v2 lists are stale
const FIXTURE_TTL_MS = 10 * 60 * 1000;     // refetch after ten minutes so scores stay fresh
function fixtureKey() { return FIXTURE_CACHE + todayKey(); }
// drop any entry left behind by an earlier build
(function dropOldFixtureCaches() {
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("pointbet.fixtures.") || (k.startsWith("wb.fixtures.") && !k.startsWith(FIXTURE_CACHE)))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {}
})();

const MIN_BOARD = 8;                      // fewer matches than this is not a usable board
const LAST_GOOD_KEY = "wb.lastfixtures.v1";
async function loadFixtures() {
  const day = todayKey();
  try {
    const cached = JSON.parse(sessionStorage.getItem(fixtureKey()) || "null");
    if (cached && Date.now() - cached.at < FIXTURE_TTL_MS && cached.list && cached.list.length >= MIN_BOARD) {
      state.fixtures = cached.list; state.fixtureSource = cached.source; return;
    }
  } catch {}
  let list = [];
  let source = "";
  try { list = await fromEspn(day); source = "espn"; } catch { list = []; }
  if (!list.length) {
    try { list = await fromSportsDb(day); source = "sportsdb"; } catch { list = []; }
  }
  // a thin feed is not a board: top it up with the bundled matches so the page is never nearly empty
  if (list.length && list.length < MIN_BOARD) {
    list = list.concat(seedFixtures(day, list.map((f) => f.id)));
    source += "+seed";
  }
  if (!list.length) {
    const last = lastGoodFixtures();
    if (last.length) { list = last; source = "cached"; }
    else { list = seedFixtures(day, []); source = "seed"; }
  }
  list.sort((a, b) => String(a.iso || a.kick).localeCompare(String(b.iso || b.kick)));
  state.fixtures = list;
  state.fixtureSource = source;
  // a feed that returned something is cached for the session and kept as the last good board,
  // so a blocked feed never leaves a phone with three matches or nothing at all
  if (/espn|sportsdb/.test(source)) {
    try { sessionStorage.setItem(fixtureKey(), JSON.stringify({ at: Date.now(), source, list })); } catch {}
    saveLastGoodFixtures(list, source);
  }
}

function seedFixtures(day, taken) {
  const used = new Set(taken || []);
  return FALLBACK.map((f, i) => ({ ...f, id: "fallback-" + i }))
    .filter((f) => !used.has(f.id))
    .map((f) => ({ ...f, status: "Scheduled", date: dayLabel(new Date().toISOString()),
      homeScore: null, awayScore: null, liveScore: "", book: null, total: null }));
}
function saveLastGoodFixtures(list, source) {
  try { localStorage.setItem(LAST_GOOD_KEY, JSON.stringify({ at: Date.now(), source, list: list.slice(0, 120) })); } catch {}
}
function lastGoodFixtures() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_GOOD_KEY) || "null");
    if (!saved || !saved.list || !saved.list.length) return [];
    // a board older than two days is not worth showing as today's matches
    if (Date.now() - saved.at > 2 * 24 * 3600 * 1000) return [];
    return saved.list;
  } catch { return []; }
}

/* ------------------------------------------------------------- bet slip */
function toggleSelection(sel) {
  // betPawa: one pick per market per match, so choosing another outcome replaces the first
  const sameMarket = state.slip.findIndex((s) => s.fixtureId === sel.fixtureId && s.market === sel.market);
  const i = state.slip.findIndex((s) => s.key === sel.key);
  if (i >= 0) state.slip.splice(i, 1);
  else {
    if (sameMarket >= 0) state.slip.splice(sameMarket, 1);
    if (state.slip.length >= WbEngine.RULES.MAX_LEGS) { toast("A betslip holds up to " + WbEngine.RULES.MAX_LEGS + " selections."); return; }
    state.slip.push(sel);
  }
  paintSlip();
  paintView();
}
const stakeNow = () => Math.max(0, Number(state.stake) || 0);
function slipPrice() {
  return WbEngine.priceSlip(state.slip, stakeNow(), state.slipType);
}
function slipStakeTotal() {
  return state.slipType === "singles" ? stakeNow() * state.slip.length : stakeNow();
}
function bonusHintText() {
  const n = state.slip.length;
  if (state.slipType !== "multi") return "";
  const q = WbEngine.qualifyingLegs(state.slip);
  const pct = WbEngine.bonusPercent(state.slip);
  if (n < WbEngine.RULES.BONUS_MIN_LEGS) return `Add ${WbEngine.RULES.BONUS_MIN_LEGS - n} more selection${WbEngine.RULES.BONUS_MIN_LEGS - n === 1 ? "" : "s"} for a Win Bonus (${WbEngine.RULES.BONUS_MIN_ODDS.toFixed(2)} minimum odds each)`;
  if (q < WbEngine.RULES.BONUS_MIN_LEGS) return `Only selections of ${WbEngine.RULES.BONUS_MIN_ODDS.toFixed(2)} or more count towards the Win Bonus (${q} so far, need ${WbEngine.RULES.BONUS_MIN_LEGS})`;
  return `Win Bonus +${pct}% on your winnings (${q} qualifying selections)`;
}
function paintSlip() {
  const sheet = $("#betSlip");
  const has = state.slip.length > 0;
  sheet.hidden = !has;
  if (typeof paintBadge === "function") paintBadge();
  $("#slipCount").textContent = state.slip.length;
  $("#tabSingle").classList.toggle("on", state.slipType === "singles");
  $("#tabMulti").classList.toggle("on", state.slipType === "multi");
  const stakeEl = $("#slipStake");
  if (document.activeElement !== stakeEl) stakeEl.value = state.stake;
  const hint = $("#bonusHint"); const ht = bonusHintText();
  hint.textContent = ht; hint.hidden = !ht;
  hint.className = "bonushint" + (WbEngine.bonusPercent(state.slip) > 0 && state.slipType === "multi" ? " on" : "");
  $("#slipBody").innerHTML = state.slip.map((s) => `
    <div class="leg">
      <div>
        <div><b>${s.pick}</b> <span class="muted small">${s.market}</span></div>
        <div class="muted small">${s.home} v ${s.away}</div>
      </div>
      <div style="text-align:right">
        <b style="color:var(--accent)">${s.odds.toFixed(2)}</b>
        <div><button class="x" data-remove="${s.key}">remove</button></div>
      </div>
    </div>`).join("");
  const pr = slipPrice();
  const multi = state.slipType === "multi";
  const f2 = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  $("#slipSum").innerHTML = has ? `
    <div class="srow"><span>${multi ? "Total odds" : state.slip.length > 1 ? "Singles" : "Odds"}</span><b>${pr.odds ? f2(pr.odds) : state.slip.length + " bets"}</b></div>
    <div class="srow"><span>Total stake</span><b>${f2(slipStakeTotal())}</b></div>
    <div class="srow"><span>Potential winnings</span><b>${f2(pr.winnings)}</b></div>
    ${pr.bonusPct ? `<div class="srow bonus"><span>Win Bonus (${pr.bonusPct}%)</span><b>+${f2(pr.bonus)}</b></div>` : ""}
    <div class="srow"><span>Withholding tax (15%)</span><b>-${f2(pr.tax)}</b></div>
    <div class="srow total"><span>Payout</span><b>${f2(pr.payout)}</b></div>` : "";
  $("#slipPlace").disabled = !has || lockedOut() || !(stakeNow() >= WbEngine.RULES.MIN_STAKE);
  $("#slipPlace").textContent = has ? `Place bet  ${f2(slipStakeTotal())}` : "Place bet";
}

/* A booking code is a short code that rebuilds a betslip, as on betPawa. Here the slip is
   packed into the code itself, so it works on any phone with no server. */
const BOOK_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
function encodeBooking(slip, mode) {
  const items = slip.map((s) => [s.fixtureId, s.market, s.pick, s.odds, s.home, s.away]);
  const json = JSON.stringify({ m: mode, i: items });
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return "WB-" + b64;
}
function decodeBooking(code) {
  try {
    const raw = String(code || "").trim().replace(/^WB-/i, "");
    const json = decodeURIComponent(escape(atob(raw.replace(/-/g, "+").replace(/_/g, "/"))));
    const o = JSON.parse(json);
    if (!o || !Array.isArray(o.i) || !o.i.length || o.i.length > WbEngine.RULES.MAX_LEGS) return null;
    return { mode: o.m === "singles" ? "singles" : "multi", legs: o.i.map(([fixtureId, market, pick, odds, home, away]) => ({
      key: `${fixtureId}|${market}|${pick}`, fixtureId, market, pick, odds: Number(odds), home, away })) };
  } catch { return null; }
}
function bookingFlow() {
  if (state.slip.length) {
    const code = encodeBooking(state.slip, state.slipType);
    try { navigator.clipboard && navigator.clipboard.writeText(code); } catch {}
    const typed = prompt("Your booking code (copied). Share it, or paste a code below to load a betslip:", code);
    if (typed && typed.trim() && typed.trim() !== code) loadBooking(typed);
  } else {
    const typed = prompt("Paste a booking code to load a betslip:");
    if (typed && typed.trim()) loadBooking(typed);
  }
}
function loadBooking(code) {
  const b = decodeBooking(code);
  if (!b) { toast("That booking code is not valid."); return false; }
  const known = new Map(state.fixtures.map((f) => [f.id, f]));
  const usable = b.legs.filter((l) => known.has(l.fixtureId) && !isClosed(known.get(l.fixtureId)));
  if (!usable.length) { toast("None of those matches can take bets any more."); return false; }
  state.slip = usable; state.slipType = b.mode; paintSlip(); paintView();
  toast(usable.length < b.legs.length ? `Loaded ${usable.length} of ${b.legs.length} selections. The rest have started.` : "Betslip loaded.");
  return true;
}
const isClosed = (f) => !!f && (f.final || /live|finished/i.test(f.status || "") || (f.homeScore !== null && f.homeScore !== undefined));

/* odds can move between picking a selection and placing the bet. betPawa asks whether to accept. */
function freshOdds(leg) {
  const f = state.fixtures.find((x) => x.id === leg.fixtureId); if (!f) return leg.odds;
  const o = oddsFor(f);
  const full = leg.pick === "Home" ? o.home : leg.pick === "Draw" ? o.draw : leg.pick === "Away" ? o.away : null;
  if (leg.market === "1X2") return full;
  if (leg.market === "1X2 1UP" || leg.market === "1X2 2UP") {
    if (leg.pick === "Draw") return o.draw;
    return WbEngine.earlyOdds(full, leg.market.endsWith("1UP") ? "1UP" : "2UP");
  }
  if (/^Over\/Under/.test(leg.market)) return /^Over/.test(leg.pick) ? o.over : o.under;
  return leg.odds;
}

function placeBet() {
  if (lockedOut()) { toast("Betting is paused while your break is active."); return; }
  if (!state.slip.length) return;
  const stake = stakeNow();
  if (!(stake >= WbEngine.RULES.MIN_STAKE)) { toast("Minimum stake is " + WbEngine.RULES.MIN_STAKE + " point."); return; }
  // matches that have started cannot take new bets
  const started = state.slip.filter((s) => isClosed(state.fixtures.find((f) => f.id === s.fixtureId)));
  if (started.length) { toast(`${started[0].home} v ${started[0].away} has started. Remove it to continue.`); return; }
  // odds changes: apply the new price, and if the player has not accepted changes, stop and show it
  const changed = state.slip.filter((s) => Math.abs(freshOdds(s) - s.odds) >= 0.005);
  if (changed.length) {
    if (!$("#acceptChanges").checked) {
      changed.forEach((s) => { s.odds = freshOdds(s); });
      paintSlip(); toast("Odds changed. Check the new payout, then place your bet."); return;
    }
    changed.forEach((s) => { s.odds = freshOdds(s); });
  }
  const total = slipStakeTotal();
  if (total > state.balance) { toast("Not enough points."); return; }
  if (state.limits.dailyCap && state.limits.dailyStake + total > state.limits.dailyCap) {
    toast("That would pass your daily stake limit."); return;
  }
  const mk = (legs, kind) => {
    const pr = WbEngine.priceSlip(legs, stake, legs.length === 1 ? "singles" : "multi");
    return { id: randomHex(6), at: now(), type: kind, stake, odds: pr.odds, potential: pr.payout, bonusPct: pr.bonusPct,
      status: "open", legs: legs.map((l) => ({ ...l, status: "open" })), code: "" };
  };
  const placed = [];
  if (state.slipType === "singles") state.slip.forEach((leg) => placed.push(mk([leg], "Single")));
  else placed.push(mk(state.slip, state.slip.length > 1 ? `${state.slip.length}-fold` : "Single"));
  placed.forEach((b) => state.bets.unshift(b));
  state.limits.dailyStake += total;
  debit(total, "stake", state.slipType === "singles" ? `${state.slip.length} single bet(s)` : `${state.slip.length}-fold`);
  state.slip = [];
  save(); paintSlip(); paintView();
  toast("Bet placed. Good luck!");
}

/* ------------------------------------------------------------ settlement */
/* A bet settles when every leg has a final score. Results come from the same
   fixture feed the odds came from, so nothing is invented. */
// what the engine needs to judge a leg: the score now, whether it is final, and the biggest leads
function scoreFor(leg) {
  const f = state.fixtures.find((x) => x.id === leg.fixtureId);
  if (!f) return null;
  const home = f.final ? f.homeScore : f.liveHome, away = f.final ? f.awayScore : f.liveAway;
  if (home === null || home === undefined || away === null || away === undefined) return null;
  return { home, away, final: !!f.final, maxHomeLead: f.maxHomeLead || 0, maxAwayLead: f.maxAwayLead || 0 };
}
function betOutcomes(bet) { return bet.legs.map((l) => WbEngine.legOutcome(l, scoreFor(l))); }

/* A bet settles as soon as the rules can decide it: a losing leg ends a multi at once, and a
   1UP or 2UP leg wins the moment the lead is reached, before full time. */
function settleBets() {
  let changed = false;
  state.bets.forEach((bet) => {
    if (bet.status !== "open") return;
    const res = WbEngine.settleBet(bet, scoreFor);
    if (!res) return;
    bet.status = res.status; bet.settledAt = now(); bet.payout = res.payout;
    if (res.status === "won") credit(res.payout, "win", `${bet.type} won`);
    else if (res.status === "void") credit(bet.stake, "refund", "Void bet refund");
    changed = true;
  });
  if (changed) { save(); paintBalance(); }
}

/* Cash out: take a share of the payout before the matches finish. Offered only while the bet is
   open, nothing has lost and at least one leg is still undecided, and it moves with the legs. */
function cashoutValue(bet) {
  return WbEngine.cashoutOffer(bet, betOutcomes(bet), 8);
}
function doCashout(id) {
  const bet = state.bets.find((b) => b.id === id);
  if (!bet || bet.status !== "open") return;
  const offer = cashoutValue(bet);
  if (!(offer > 0)) { toast("Cash out is not available for this bet."); return; }
  bet.status = "cashed"; bet.payout = offer; bet.settledAt = now();
  credit(offer, "cashout", `${bet.type} cashed out`);
  save(); paintView();
  toast(`Cashed out ${money(offer)} points.`);
}

function paintView() {
  const view = $("#view");
  if (state.tab === "football") view.innerHTML = sportsView();
  if (state.tab === "live") view.innerHTML = liveView();
  if (state.tab === "bets") view.innerHTML = betsView();
  if (WbCasinoUI) WbCasinoUI.setActive(state.tab === "casino");
  if (state.tab === "casino") {
    view.innerHTML = casinoView();
    WbCasinoUI.render();
  } else if (WbCasinoUI) {
    WbCasinoUI.leave();          // leaving the casino tab folds any open game away cleanly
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
  const o = oddsFor(f);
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
  const kind = (market) => (market.endsWith("1UP") ? "1UP" : "2UP");
  const upRow = (market, title) => `
    <div class="market">
      <div class="mhead">
        <div class="mname">${market} <span>| Full Time</span>${info(title)}</div>
      </div>
      <div class="oddsrow">
        ${sel("Home", market, WbEngine.earlyOdds(o.home, kind(market)), "1")}
        ${sel("Draw", market, o.draw, "X")}
        ${sel("Away", market, WbEngine.earlyOdds(o.away, kind(market)), "2")}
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
      ${state.showUp ? upRow("1X2 1UP", "Early payout: your team going 1 goal ahead wins the bet at once, even if the match turns around. Otherwise it follows the full time result.") : ""}
      ${state.showUp ? upRow("1X2 2UP", "Early payout: your team going 2 goals ahead wins the bet at once, even if the match turns around. Otherwise it follows the full time result.") : ""}
      <div class="market">
        <div class="mhead">
          <div class="mname">Over / Under ${o.line} <span>| Full Time</span>${info("Total goals in the match. Over wins if there are more than " + o.line + ".")}</div>
        </div>
        <div class="oddsrow">
          ${sel("Over " + o.line, "Over/Under " + o.line, o.over, "Over")}
          ${sel("Under " + o.line, "Over/Under " + o.line, o.under, "Under")}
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
  const outcomes = b.status === "open" ? betOutcomes(b) : b.legs.map((l) => l.status === "open" ? "pending" : l.status);
  const f2 = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const label = { open: "OPEN", won: "WON", lost: "LOST", void: "VOID", cashed: "CASHED OUT" }[b.status] || b.status.toUpperCase();
  const cls = b.status === "open" ? "open" : (b.status === "won" || b.status === "cashed") ? "won" : "lost";
  const live = (l) => {
    const f = state.fixtures.find((x) => x.id === l.fixtureId);
    if (!f) return "";
    if (f.final) return `FT ${f.homeScore}-${f.awayScore}`;
    if (f.liveScore) return `Live ${f.liveScore}`;
    return f.kick || "";
  };
  const dot = (o) => o === "won" ? "&#10003;" : o === "lost" ? "&#10005;" : "&#8226;";
  const offer = b.status === "open" ? cashoutValue(b) : 0;
  const result = b.status === "won" ? `Paid ${f2(b.payout || b.potential)}` : b.status === "cashed" ? `Cashed out ${f2(b.payout)}`
    : b.status === "void" ? `Stake returned ${f2(b.stake)}` : b.status === "lost" ? "No return" : `Payout if it wins ${f2(b.potential)}`;
  return `
    <div class="card betcard">
      <div class="row">
        <div><b>${b.type}</b> <span class="muted small">${when}</span></div>
        <span class="badge ${cls}">${label}</span>
      </div>
      <div style="margin:8px 0">
        ${b.legs.map((l, i) => `
          <div class="leg">
            <div class="ldot ${outcomes[i]}">${dot(outcomes[i])}</div>
            <div style="flex:1;min-width:0">
              <div><b>${l.pick}</b> <span class="muted small">${l.market}</span></div>
              <div class="muted small">${l.home} v ${l.away} <span class="lscore">${live(l)}</span></div>
            </div>
            <div style="text-align:right"><b style="color:var(--accent)">${l.odds.toFixed(2)}</b></div>
          </div>`).join("")}
      </div>
      ${b.bonusPct ? `<div class="bonusline">Win Bonus +${b.bonusPct}% included</div>` : ""}
      <div class="row small muted">
        <span>Stake <b style="color:var(--text)">${f2(b.stake)}</b></span>
        <span>Odds <b style="color:var(--text)">${f2(b.odds)}</b></span>
        <span class="resline ${cls}">${result}</span>
      </div>
      ${offer > 0 ? `<button class="cashbtn" data-cashout="${b.id}">Cash out <b>${f2(offer)}</b></button>` : ""}
      ${b.status === "open" ? `<button class="ghost bkbtn" data-rebook="${b.id}">Booking code</button>` : ""}
    </div>`;
}

function casinoView() {
  return `<div id="casinoRoot"></div>`;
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
  if (el.id === "slipClose") { $("#betSlip").hidden = true; return; }
  if (el.id === "slipClear") { state.slip = []; paintSlip(); paintView(); return; }
  if (el.id === "slipPlace") { placeBet(); return; }
  if (el.dataset.slipmode) { state.slipType = el.dataset.slipmode; paintSlip(); return; }
  if (el.dataset.slipstep) { state.stake = Math.max(1, (Number(state.stake) || 0) + Number(el.dataset.slipstep)); paintSlip(); return; }
  if (el.id === "bookingBtn") { bookingFlow(); return; }
  if (el.dataset.cashout) { doCashout(el.dataset.cashout); return; }
  if (el.dataset.rebook) {
    const b = state.bets.find((x) => x.id === el.dataset.rebook);
    if (b) { const code = encodeBooking(b.legs, b.legs.length > 1 ? "multi" : "singles");
      try { navigator.clipboard && navigator.clipboard.writeText(code); } catch {} prompt("Booking code for this bet (copied):", code); }
    return;
  }
  if (el.dataset.stake) { state.stake = Number(el.dataset.stake); paintSlip(); return; }
  if (el.dataset.bets) { state.betsFilter = el.dataset.bets; paintView(); return; }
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

document.addEventListener("input", (e) => {
  if (e.target.id === "slipStake") { state.stake = Number(e.target.value) || 0; paintSlip(); }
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
    if (window.WbCasinoUI) WbCasinoUI.init(window.__wbHost);
    applyHourlyReset(false);       // a player away for hours comes back to a fresh balance
    paintBalance();
    paintResetClock();
    splash.step(38, "Getting today's matches...");
    await loadFixtures();
    splash.step(78, "Setting your odds...");
    settleBets();
    paintView();
    paintSlip();
    setInterval(() => { settleBets(); }, 60000);
    // first open, or not yet verified: show the BetMalawi welcome, login and KYC flow
    if (window.WbOnboarding) { WbOnboarding.init({ done: () => { paintView(); } }); WbOnboarding.start(); }
  } catch (err) {
    console.error("boot failed", err);
    try { paintView(); } catch {}
  } finally {
    splash.finish();
  }
}
boot();


/* ----------------------------------------------------- hourly points reset
   Points are play money that go back to the starting amount every hour, counted from the
   player's first visit. Open bets are settled or cancelled first so nothing is lost silently:
   a bet still waiting on a match keeps its stake out of the reset and stays open. */
function applyHourlyReset(force) {
  const r = WbEngine.resetState(now(), state.lastResetAt);
  if (!r.due && !force) return false;
  const openStake = state.bets.filter((b) => b.status === "open").reduce((a, b) => a + b.stake, 0);
  state.balance = Math.max(0, WbEngine.RULES.START_POINTS - openStake);
  state.lastResetAt = r.newLastResetAt || now();
  state.limits.dailyStake = 0;
  state.ledger.unshift({ at: now(), type: "reset", amount: state.balance, note: "Hourly points reset" });
  state.ledger = state.ledger.slice(0, 300);
  save(); paintBalance();
  toast("Your points were reset to " + money(WbEngine.RULES.START_POINTS) + ".");
  return true;
}
function paintResetClock() {
  const el = document.getElementById("resetClock"); if (!el) return;
  const r = WbEngine.resetState(now(), state.lastResetAt);
  el.textContent = "Resets in " + WbEngine.countdown(r.remainingMs);
  if (r.due) applyHourlyReset();
}
setInterval(paintResetClock, 1000);

/* ------------------------------------------------- bridge for the casino screens */
window.__wbHost = {
  balance: () => state.balance,
  debit: (a, t, n) => debit(a, t, n),
  credit: (a, t, n) => credit(a, t, n),
  paintBalance: () => paintBalance(),
  toast: (m) => toast(m),
  save: () => save(),
  canStake(stake) {
    if (lockedOut()) { toast("Casino is paused while your break is active."); return false; }
    if (state.limits.dailyCap && state.limits.dailyStake + stake > state.limits.dailyCap) {
      toast("That would pass your daily stake limit."); return false;
    }
    state.limits.dailyStake += stake; return true;
  },
  recordPlay(id) {
    const r = WbCasinoUI.state.recent; const i = r.indexOf(id); if (i >= 0) r.splice(i, 1); r.unshift(id);
  },
  // a fair number from the player's seed and a counter that goes up every round
  async fair(label) {
    state.nonce += 1; const nonce = state.nonce;
    const hex = await sha256(`${state.seed}:${nonce}:${label}`);
    save();
    return { r: parseInt(hex.slice(0, 13), 16) / 2 ** 52, nonce };
  },
};
