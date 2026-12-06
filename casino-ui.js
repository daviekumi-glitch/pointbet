/* BetMalawi casino screens: the lobby in the betPawa layout, and the games themselves.
   The rules live in casino.js and are tested there; this file only draws and wires them.
   Points only. The host page supplies: balance, debit, credit, fair(), toast, save, repaint. */
"use strict";
(function (root) {
  const C = root.WbCasino;
  let hostRef = null;                    // set by init(), or read lazily from the page
  const hostGet = () => hostRef || root.__wbHost;
  const ui = {
    cat: "home",                         // lobby category chip
    game: null,                          // open game id, or null for the lobby
    stars: new Set(),                    // favourited game ids
    recent: [],                          // recently played, newest first
    search: "",
  };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const money = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const $ = (sel, el) => (el || document).querySelector(sel);

  /* ---------------------------------------------------------------- tile art
     Each tile is drawn in code from the game's two colours and a simple shape, so it
     looks like its own game without borrowing anyone's artwork. */
  function art(g) {
    const [bg, hi] = g.palette;
    const shapes = {
      aviator:   `<path d="M10 62 L52 42 L48 34 L96 14 L80 40 L96 62 L48 52 Z" fill="${hi}"/><path d="M0 70 Q40 60 70 28" stroke="${hi}" stroke-width="3" fill="none"/>`,
      airace:    `<path d="M14 52 L58 34 L52 26 L100 8 L84 36 L100 56 L52 46 Z" fill="${hi}"/><circle cx="26" cy="26" r="8" fill="#ffd21a"/>`,
      jetx:      `<path d="M8 44 L60 30 L96 6 L82 34 L60 42 Z" fill="${hi}"/><path d="M10 54 H56" stroke="${hi}" stroke-width="3"/>`,
      navigator: `<path d="M12 50 L56 36 L52 28 L98 12 L82 38 L98 58 L52 48 Z" fill="${hi}"/>`,
      furyflight:`<path d="M10 56 L54 36 L50 26 L100 6 L86 36 L100 60 L50 50 Z" fill="${hi}"/><circle cx="84" cy="14" r="6" fill="#fff" opacity=".7"/>`,
      wheelofluck:`<circle cx="54" cy="36" r="28" fill="none" stroke="${hi}" stroke-width="7" stroke-dasharray="14 7"/><circle cx="54" cy="36" r="9" fill="#ffd84d"/>`,
      chickenroute:`<ellipse cx="54" cy="38" rx="24" ry="20" fill="#fff"/><circle cx="64" cy="26" r="9" fill="#fff"/><path d="M71 26 L82 29 L71 32Z" fill="${hi}"/><circle cx="66" cy="24" r="2" fill="#222"/><path d="M60 18 Q64 8 68 18" fill="#e5173f"/>`,
      multihot5: `<text x="54" y="50" font-size="40" font-weight="900" text-anchor="middle" fill="${hi}" font-family="Arial Black,Arial">777</text>`,
      casinoisland:`<text x="54" y="52" font-size="46" font-weight="900" text-anchor="middle" fill="${hi}" font-family="Arial Black,Arial">7</text><path d="M14 60 Q54 48 94 60" stroke="#fff" stroke-width="2.5" fill="none" opacity=".6"/>`,
    };
    return `<svg viewBox="0 0 108 72" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="gr-${g.id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#0c0a14"/></linearGradient></defs>
      <rect width="108" height="72" fill="url(#gr-${g.id})"/>${shapes[g.id] || ""}</svg>`;
  }
  function tile(g) {
    const starred = ui.stars.has(g.id);
    return `<button class="ctile" data-cgame="${g.id}" aria-label="Play ${esc(g.name)}">
      <div class="cart">${art(g)}</div>
      ${g.badge ? `<span class="cbadge ${/exclusive/i.test(g.badge) ? "excl" : /new/i.test(g.badge) ? "new" : ""}">${esc(g.badge)}</span>` : ""}
      <span class="cstar ${starred ? "on" : ""}" data-cstar="${g.id}" role="button" aria-label="Favourite ${esc(g.name)}">${starred ? "&#9733;" : "&#9734;"}</span>
      <span class="cname">${esc(g.name)}</span>
    </button>`;
  }

  /* ------------------------------------------------------------------ lobby */
  function lobbyHtml() {
    const chips = C.CATEGORIES.map((c) =>
      `<button class="cchip ${ui.cat === c.id ? "on" : ""}" data-ccat="${c.id}">${esc(c.label)}</button>`).join("");
    const q = ui.search.trim().toLowerCase();
    let list = C.GAMES.slice();
    if (q) list = list.filter((g) => g.name.toLowerCase().includes(q));
    else if (ui.cat === "star") list = list.filter((g) => ui.stars.has(g.id));
    else if (ui.cat !== "home" && ui.cat !== "all") list = list.filter((g) => g.cats.includes(ui.cat));

    const section = (title, games) => games.length
      ? `<h3 class="csec">${title}</h3><div class="cgrid">${games.map(tile).join("")}</div>` : "";
    const recent = ui.recent.map((id) => C.GAMES.find((g) => g.id === id)).filter(Boolean).slice(0, 6);

    let body;
    if (q || ui.cat !== "home") {
      body = list.length ? `<div class="cgrid">${list.map(tile).join("")}</div>`
        : `<div class="cempty">No games here yet.</div>`;
    } else {
      body = section("&#127474;&#127484; Most Popular in Malawi", C.GAMES.filter((g) => g.cats.includes("popular")))
           + section("&#127922; Recently Played", recent);
    }
    return `
      <div class="cchips">
        <button class="cchip icon ${ui.search || ui.showSearch ? "on" : ""}" data-csearch="1" aria-label="Search games">&#128269;</button>
        <button class="cchip icon ${ui.cat === "star" ? "on" : ""}" data-ccat="star" aria-label="Favourites">&#9734;</button>
        ${chips}
      </div>
      ${ui.showSearch ? `<input id="cSearch" class="csearch" placeholder="Search games" value="${esc(ui.search)}" autocomplete="off">` : ""}
      ${body}
      <p class="cnote">Points only. These games use play points that reset every hour, never money.</p>`;
  }

  /* --------------------------------------------------------------- game shell */
  function shell(g, inner) {
    return `
      <div class="gbar">
        <button class="gback" data-cback="1" aria-label="Back to lobby">&#10005;</button>
        <div class="gtitle">${esc(g.name)}</div>
        <div class="gbal">${money(hostGet().balance())} <small>pts</small></div>
      </div>
      <div class="gbody">${inner}</div>`;
  }
  const stakeBox = (id, value) => `
    <div class="stakebox">
      <button class="sbtn" data-step="${id}:-1" aria-label="Lower stake">&minus;</button>
      <input id="${id}" class="sinp" type="number" inputmode="decimal" min="${C.LIMITS.MIN_STAKE}" step="1" value="${value}">
      <button class="sbtn" data-step="${id}:1" aria-label="Raise stake">+</button>
    </div>
    <div class="squick">${[32, 80, 160, 400].map((v) => `<button data-qs="${id}:${v}">${v}</button>`).join("")}</div>`;
  const readStake = (id) => Math.round((Number($("#" + id).value) || 0) * 100) / 100;

  /* ============================================================== CRASH GAMES
     Aviator, Air Ace, JetX, Navigator, Fury Flight. Two independent bets per round, each
     with its own stake, a manual cash out and an optional auto cash out. Between rounds
     there is a short wait to place bets; during a round the multiplier climbs until it
     flies away. Bets placed during a round wait for the next one, as in the real games. */
  const crash = { phase: "idle", t0: 0, point: 1, mult: 1, raf: 0, history: [], bets: [null, null], countdown: 0, timer: 0, round: 0 };

  function crashHtml(g) {
    const bet = (i) => `
      <div class="cbet" data-slot="${i}">
        <div class="cbet-tabs"><span class="on">Bet</span><span>Auto</span></div>
        <div class="cbet-row">
          <div class="cbet-stake">${stakeBox("cs" + i, 10)}</div>
          <button class="cbet-go" id="cgo${i}" data-cgo="${i}"></button>
        </div>
        <label class="cbet-auto"><input type="checkbox" id="cauto${i}"> Auto cash out at
          <input id="cat${i}" class="catv" type="number" step="0.1" min="1.1" value="2.00">x</label>
      </div>`;
    return `
      <div class="chist" id="chist">${crash.history.slice(0, 14).map(histChip).join("")}</div>
      <div class="cstage ${g.id}" id="cstage">
        <canvas id="ccanvas" width="640" height="320"></canvas>
        <div class="cmult" id="cmult">1.00x</div>
        <div class="cstat" id="cstat">Waiting for the next round</div>
      </div>
      ${bet(0)}${bet(1)}
      <div class="fairbox" id="cfair"></div>`;
  }
  const histChip = (m) => `<span class="hchip ${m >= 10 ? "h3" : m >= 2 ? "h2" : "h1"}">${m.toFixed(2)}x</span>`;

  function paintCrashButtons() {
    [0, 1].forEach((i) => {
      const b = $("#cgo" + i); if (!b) return;
      const s = crash.bets[i];
      b.className = "cbet-go";
      if (crash.phase === "flying" && s && s.live) {
        const now = Math.floor(s.stake * crash.mult * 100) / 100;
        b.classList.add("cash");
        b.innerHTML = `Cash out<br><b>${money(now)}</b> pts`;
      } else if (s && !s.live) {
        b.classList.add("queued");
        b.innerHTML = `Waiting for next round<br><small>Tap to cancel</small>`;
      } else if (crash.phase === "betting" && s && s.live === false) {
        b.classList.add("queued"); b.innerHTML = `Bet placed<br><small>Tap to cancel</small>`;
      } else {
        b.innerHTML = `Bet<br><b>${money(readStake("cs" + i) || 0)}</b> pts`;
      }
    });
  }

  function drawCrash() {
    const cv = $("#ccanvas"); if (!cv) return;
    const x = cv.getContext("2d"), W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    const total = C.timeAt(Math.max(2, crash.mult * 1.15), 1);
    const elapsed = crash.phase === "flying" ? performance.now() - crash.t0 : crash.phase === "crashed" ? crash.tEnd : 0;
    const frac = Math.min(1, elapsed / Math.max(1, total));
    const px = 24 + frac * (W - 90);
    const py = H - 24 - Math.min(1, (crash.mult - 1) / Math.max(1, crash.mult * 1.1)) * (H - 80);
    const col = crash.phase === "crashed" ? "#7a7a7a" : "#e5173f";
    // curve with a filled area under it
    x.beginPath(); x.moveTo(24, H - 24);
    const steps = 40;
    for (let i = 1; i <= steps; i++) {
      const f = (i / steps) * frac, tt = f * total;
      const m = C.multiplierAt(tt, 1);
      const cx = 24 + f * (W - 90);
      const cy = H - 24 - Math.min(1, (m - 1) / Math.max(1, crash.mult * 1.1)) * (H - 80);
      x.lineTo(cx, cy);
    }
    x.strokeStyle = col; x.lineWidth = 4; x.stroke();
    x.lineTo(px, H - 24); x.closePath(); x.fillStyle = crash.phase === "crashed" ? "rgba(120,120,120,.25)" : "rgba(229,23,63,.38)"; x.fill();
    // the plane
    if (crash.phase !== "crashed" || frac < 1) {
      x.save(); x.translate(px, py); x.rotate(-0.42);
      x.fillStyle = crash.phase === "crashed" ? "#888" : "#ff3b5c";
      x.beginPath(); x.moveTo(-26, 8); x.lineTo(20, 0); x.lineTo(-26, -8); x.lineTo(-18, 0); x.closePath(); x.fill();
      x.fillRect(-8, -16, 6, 32); x.restore();
    }
  }

  function crashStatus(msg) { const s = $("#cstat"); if (s) s.textContent = msg; }
  function setMult(m, cls) {
    const el = $("#cmult"); if (!el) return;
    el.textContent = m.toFixed(2) + "x"; el.className = "cmult " + (cls || "");
  }

  function startBettingWindow() {
    crash.phase = "betting"; crash.mult = 1; setMult(1, "");
    crash.countdown = 5; crash.round += 1;
    // a bet queued during the last round goes live now
    crash.bets.forEach((b) => { if (b) b.live = false; });
    const tick = () => {
      if (ui.game == null || !C.GAMES.find((x) => x.id === ui.game && x.kind === "crash")) { crash.phase = "idle"; return; }
      crashStatus(crash.countdown > 0 ? `Next round in ${crash.countdown}s. Place your bets.` : "Taking off");
      paintCrashButtons();
      if (crash.countdown <= 0) { launch(); return; }
      crash.countdown -= 1; crash.timer = setTimeout(tick, 1000);
    };
    tick();
  }

  async function launch() {
    // lock in whatever is staked; the fair number is fixed before the plane moves
    const r = await hostGet().fair("crash:" + crash.round);
    crash.point = C.crashPoint(r.r, 0.03);
    crash.nonce = r.nonce;
    crash.bets.forEach((b) => { if (b) b.live = true; });
    crash.phase = "flying"; crash.t0 = performance.now(); crash.tEnd = 0;
    crashStatus("");
    const frame = () => {
      if (crash.phase !== "flying") return;
      const t = performance.now() - crash.t0;
      crash.mult = C.multiplierAt(t, 1);
      // auto cash out the instant the target is reached
      crash.bets.forEach((b, i) => {
        if (b && b.live && !b.done && b.auto && crash.mult >= b.auto && b.auto < crash.point) cashOut(i, b.auto);
      });
      if (crash.mult >= crash.point) { return burst(t); }
      setMult(crash.mult, crash.mult >= 10 ? "big" : crash.mult >= 2 ? "mid" : "");
      paintCrashButtons(); drawCrash();
      crash.raf = requestAnimationFrame(frame);
    };
    crash.raf = requestAnimationFrame(frame);
  }

  function burst(t) {
    crash.phase = "crashed"; crash.tEnd = t; crash.mult = crash.point;
    setMult(crash.point, "gone");
    crashStatus("Flew away!");
    crash.history.unshift(crash.point);
    const h = $("#chist"); if (h) h.innerHTML = crash.history.slice(0, 14).map(histChip).join("");
    // every bet still holding loses its stake, which was already taken
    crash.bets.forEach((b, i) => { if (b && b.live && !b.done) { hostGet().toast(`Flew away at ${crash.point.toFixed(2)}x`); crash.bets[i] = null; } });
    drawCrash(); paintCrashButtons();
    const fair = $("#cfair");
    if (fair) fair.textContent = `Round ${crash.round}: crash point ${crash.point.toFixed(2)}x, from your seed and counter ${crash.nonce}.`;
    hostGet().save();
    crash.timer = setTimeout(() => { if (ui.game) startBettingWindow(); }, 2600);
  }

  function cashOut(i, at) {
    const b = crash.bets[i]; if (!b || !b.live || b.done) return;
    const mult = at || crash.mult;
    const res = C.crashSettle(b.stake, crash.point, mult);
    b.done = true;
    if (res.win) { hostGet().credit(res.payout, "casino", `${b.game} cashed out ${res.mult.toFixed(2)}x`); hostGet().toast(`Won ${money(res.payout)} pts at ${res.mult.toFixed(2)}x`); }
    crash.bets[i] = null; hostGet().paintBalance(); hostGet().save(); paintCrashButtons();
  }

  function pressBet(i, g) {
    const s = crash.bets[i];
    if (crash.phase === "flying" && s && s.live) return cashOut(i);
    if (s && !s.live) {                        // cancel a queued bet and give the stake back
      hostGet().credit(s.stake, "refund", "Cancelled bet"); crash.bets[i] = null; hostGet().paintBalance(); hostGet().save();
      return paintCrashButtons();
    }
    const stake = readStake("cs" + i);
    const ok = C.checkStake(stake, hostGet().balance());
    if (!ok.ok) return hostGet().toast(ok.why);
    if (!hostGet().canStake(stake)) return;
    hostGet().debit(stake, "casino", `${g.name} bet`);
    const auto = $("#cauto" + i).checked ? Number($("#cat" + i).value) : 0;
    crash.bets[i] = { stake, live: false, done: false, auto: auto >= 1.1 ? auto : 0, game: g.name };
    hostGet().paintBalance(); hostGet().save(); paintCrashButtons();
    hostGet().recordPlay(g.id);
  }

  function openCrash(g) {
    cancelAnimationFrame(crash.raf); clearTimeout(crash.timer);
    crash.phase = "idle"; crash.bets = [null, null]; crash.mult = 1;
    $("#casinoRoot").innerHTML = shell(g, crashHtml(g));
    paintCrashButtons(); drawCrash();
    startBettingWindow();
  }
  function closeCrash() {
    cancelAnimationFrame(crash.raf); clearTimeout(crash.timer);
    // anything staked but not yet flown is handed back; a flying bet is forfeited
    crash.bets.forEach((b) => { if (b && !b.live) hostGet().credit(b.stake, "refund", "Left the game before take off"); });
    crash.bets = [null, null]; crash.phase = "idle";
  }

  /* =================================================================== router */
  function render() {
    const mount = $("#casinoRoot"); if (!mount) return;
    if (!ui.game) { closeAnyGame(); mount.innerHTML = lobbyHtml(); return; }
    const g = C.GAMES.find((x) => x.id === ui.game);
    if (g.kind === "crash") return openCrash(g);
    closeCrash();
    if (root.WbCasinoGames) root.WbCasinoGames.renderGame(g);
  }
  function closeAnyGame() { closeCrash(); if (root.WbCasinoGames) root.WbCasinoGames.leave(); }

  function open(id) { ui.game = id; hostGet().recordPlay(id); render(); }

  function onClick(e) {
    const t = e.target;
    const star = t.closest("[data-cstar]");
    if (star) { const id = star.dataset.cstar; ui.stars.has(id) ? ui.stars.delete(id) : ui.stars.add(id); hostGet().save(); render(); e.stopPropagation(); return true; }
    const tl = t.closest("[data-cgame]"); if (tl) { open(tl.dataset.cgame); return true; }
    const ch = t.closest("[data-ccat]"); if (ch) { ui.cat = ch.dataset.ccat; ui.search = ""; render(); return true; }
    if (t.closest("[data-csearch]")) { ui.showSearch = !ui.showSearch; render(); const i = $("#cSearch"); if (i) i.focus(); return true; }
    if (t.closest("[data-cback]")) { closeAnyGame(); ui.game = null; render(); return true; }
    const go = t.closest("[data-cgo]");
    if (go) { pressBet(Number(go.dataset.cgo), C.GAMES.find((x) => x.id === ui.game)); return true; }
    const st = t.closest("[data-step]");
    if (st) { const [id, d] = st.dataset.step.split(":"); const inp = $("#" + id); inp.value = Math.max(C.LIMITS.MIN_STAKE, (Number(inp.value) || 0) + Number(d)); paintCrashButtons(); return true; }
    const qs = t.closest("[data-qs]");
    if (qs) { const [id, v] = qs.dataset.qs.split(":"); $("#" + id).value = v; paintCrashButtons(); return true; }
    return false;
  }
  function onInput(e) {
    if (e.target.id === "cSearch") { ui.search = e.target.value; const keep = e.target.selectionStart; render(); const i = $("#cSearch"); if (i) { i.focus(); i.setSelectionRange(keep, keep); } }
    if (/^cs\d$/.test(e.target.id)) paintCrashButtons();
  }

  function init(h) {
    hostRef = h || null;
    document.addEventListener("click", (e) => { if (ui.__active && onClick(e)) e.stopPropagation(); }, true);
    document.addEventListener("input", onInput);
    return api;
  }
  const api = {
    init, render, state: ui, crash,
    setActive(on) { ui.__active = on; },
    load(saved) { if (!saved) return; (saved.stars || []).forEach((s) => ui.stars.add(s)); ui.recent = saved.recent || []; },
    dump() { return { stars: [...ui.stars], recent: ui.recent.slice(0, 8) }; },
    leave() { ui.game = null; closeAnyGame(); },
    _crash: { cashOut, pressBet, paintCrashButtons },
  };
  root.WbCasinoUI = api;
})(typeof window !== "undefined" ? window : globalThis);
