/* The non-crash games: Chicken Route, Wheel of Luck, and the slots (Multi Hot 5, Casino Island).
   They register themselves with the casino screens and use the same shell, stake box and
   host functions. Rules come from casino.js; this file draws and wires them. */
"use strict";
(function (root) {
  const C = root.WbCasino;
  const UI = () => root.WbCasinoUI;
  const $ = (s, el) => (el || document).querySelector(s);
  const money = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const host = () => root.__wbHost;

  function shell(g, inner) {
    return `
      <div class="gbar">
        <button class="gback" data-cback="1" aria-label="Back to lobby">&#10005;</button>
        <div class="gtitle">${g.name}</div>
        <div class="gbal" id="gbal">${money(host().balance())} <small>pts</small></div>
      </div>
      <div class="gbody">${inner}</div>`;
  }
  const stakeBox = (id, value) => `
    <div class="stakebox">
      <button class="sbtn" data-gstep="${id}:-1" aria-label="Lower stake">&minus;</button>
      <input id="${id}" class="sinp" type="number" inputmode="decimal" min="${C.LIMITS.MIN_STAKE}" step="1" value="${value}">
      <button class="sbtn" data-gstep="${id}:1" aria-label="Raise stake">+</button>
    </div>
    <div class="squick">${[32, 80, 160, 400].map((v) => `<button data-gqs="${id}:${v}">${v}</button>`).join("")}</div>`;
  const readStake = (id) => Math.round((Number($("#" + id).value) || 0) * 100) / 100;
  const refreshBal = () => { const b = $("#gbal"); if (b) b.innerHTML = `${money(host().balance())} <small>pts</small>`; host().paintBalance(); };

  // take a stake, or explain why not. Returns the stake or 0.
  function takeStake(id, label) {
    const stake = readStake(id);
    const ok = C.checkStake(stake, host().balance());
    if (!ok.ok) { host().toast(ok.why); return 0; }
    if (!host().canStake(stake)) return 0;
    host().debit(stake, "casino", label + " stake");
    refreshBal();
    return stake;
  }

  /* ============================================================ CHICKEN ROUTE
     Pick a difficulty, place a stake, then step across the lanes one at a time. Every
     safe step raises the multiplier; cash out whenever you like. A hit loses the stake. */
  const chick = { on: false, level: "easy", stake: 0, steps: 0, hit: 0, nonce: 0, over: false };

  function chickenHtml() {
    const L = C.CHICKEN_LEVELS[chick.level];
    const lanes = [];
    for (let n = 1; n <= Math.min(L.steps, 12); n++) {
      const cleared = chick.on && n <= chick.steps;
      const here = chick.on && n === chick.steps + 1;
      lanes.push(`<div class="lane ${cleared ? "done" : ""} ${here ? "next" : ""}">
        <b>${C.chickenMultiplier(chick.level, n).toFixed(2)}x</b></div>`);
    }
    const mult = chick.on ? C.chickenMultiplier(chick.level, chick.steps) : 1;
    return `
      <div class="clevels">${Object.keys(C.CHICKEN_LEVELS).map((k) =>
        `<button class="clv ${k === chick.level ? "on" : ""}" data-clvl="${k}" ${chick.on ? "disabled" : ""}>${C.CHICKEN_LEVELS[k].label}</button>`).join("")}</div>
      <div class="croad" id="croad">
        <div class="cchicken ${chick.over ? "hit" : ""}" style="left:${6 + Math.min(chick.steps, 12) * 7.4}%">&#128020;</div>
        <div class="clanes">${lanes.join("")}</div>
      </div>
      <div class="cinfo" id="cinfo">${chick.over ? "Hit by a car. Better luck next time." :
        chick.on ? `${chick.steps} step${chick.steps === 1 ? "" : "s"} cleared. Now ${mult.toFixed(2)}x` : "Choose a level, set a stake and start."}</div>
      ${chick.on ? "" : stakeBox("chs", 10)}
      <div class="cactions">
        ${chick.on
          ? `<button class="cgo go" data-chstep="1">Step forward</button>
             <button class="cgo cash" data-chcash="1" ${chick.steps < 1 ? "disabled" : ""}>Cash out<br><b>${money(chick.stake * mult)}</b> pts</button>`
          : `<button class="cgo go" data-chstart="1">Start<br><b>${money(readStakeSafe("chs"))}</b> pts</button>`}
      </div>
      <div class="fairbox" id="chfair"></div>`;
  }
  function readStakeSafe(id) { const e = $("#" + id); return e ? Math.round((Number(e.value) || 0) * 100) / 100 : 10; }
  function paintChicken(g) { $("#casinoRoot").innerHTML = shell(g, chickenHtml()); }

  async function chickenStart(g) {
    const stake = takeStake("chs", g.name); if (!stake) return;
    const r = await host().fair("chicken");
    chick.on = true; chick.over = false; chick.stake = stake; chick.steps = 0;
    chick.hit = C.chickenHitStep(chick.level, r.r); chick.nonce = r.nonce;
    host().recordPlay(g.id); host().save(); paintChicken(g);
  }
  function chickenStep(g) {
    if (!chick.on) return;
    const next = chick.steps + 1;
    if (chick.hit && next >= chick.hit) {         // the car gets her on this step
      chick.over = true; chick.on = false; chick.steps = Math.max(0, next - 1) ; chick.steps = next;
      host().toast("Hit! Stake lost."); host().save(); paintChicken(g);
      const f = $("#chfair"); if (f) f.textContent = `The car was on lane ${chick.hit}, fixed from your seed and counter ${chick.nonce} before you moved.`;
      chick.steps = 0; return;
    }
    chick.steps = next;
    const L = C.CHICKEN_LEVELS[chick.level];
    if (chick.steps >= L.steps) return chickenCash(g);   // crossed every lane: pay out automatically
    paintChicken(g);
  }
  function chickenCash(g) {
    if (!chick.on || chick.steps < 1) return;
    const res = C.chickenCashout(chick.level, chick.stake, chick.steps, chick.hit);
    chick.on = false;
    if (res.win) { host().credit(res.payout, "casino", `${g.name} cashed out ${res.mult.toFixed(2)}x`); host().toast(`Won ${money(res.payout)} pts at ${res.mult.toFixed(2)}x`); }
    refreshBal(); host().save();
    chick.steps = 0; chick.over = false; paintChicken(g);
    const f = $("#chfair"); if (f) f.textContent = `The car was on lane ${chick.hit || "none"}, fixed from your seed and counter ${chick.nonce} before you moved.`;
  }

  /* ============================================================ WHEEL OF LUCK
     One stake, one spin. The wheel animates and lands on the segment the fair number chose. */
  const wheel = { spinning: false, angle: 0, last: null };

  function wheelSvg() {
    const segs = C.WHEEL_SEGMENTS, n = segs.length, R = 118, cx = 130, cy = 130;
    // slice widths follow the weights so rare prizes look small, like a real wheel
    const total = segs.reduce((a, s) => a + s.weight, 0);
    // but a 0.2 weight slice would be invisible, so draw equal slices and keep the odds in the maths
    let paths = "";
    segs.forEach((s, i) => {
      const a0 = (i / n) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
      const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
      const mid = (a0 + a1) / 2, tx = cx + R * 0.68 * Math.cos(mid), ty = cy + R * 0.68 * Math.sin(mid);
      paths += `<path d="M${cx} ${cy} L${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1} Z" fill="${s.color}" stroke="#0c0a14" stroke-width="2"/>
        <text x="${tx}" y="${ty}" fill="#fff" font-size="17" font-weight="800" text-anchor="middle" dominant-baseline="middle"
         transform="rotate(${(mid * 180) / Math.PI + 90} ${tx} ${ty})">${s.label}</text>`;
    });
    return `<svg viewBox="0 0 260 260" class="wsvg" id="wsvg" style="transform:rotate(${wheel.angle}deg)">${paths}
      <circle cx="${cx}" cy="${cy}" r="16" fill="#ffd84d" stroke="#0c0a14" stroke-width="3"/></svg>`;
  }
  function wheelHtml() {
    return `
      <div class="wwrap"><div class="wpin">&#9660;</div>${wheelSvg()}</div>
      <div class="cinfo" id="winfo">${wheel.last ? (wheel.last.win ? `Landed on ${wheel.last.seg.label}. Won ${money(wheel.last.payout)} pts!` : "Landed on 0x. Spin again.") : "Set a stake and spin."}</div>
      ${stakeBox("ws", 10)}
      <div class="cactions"><button class="cgo go" data-wspin="1" ${wheel.spinning ? "disabled" : ""}>Spin<br><b id="wsv">${money(readStakeSafe("ws"))}</b> pts</button></div>
      <div class="fairbox" id="wfair"></div>`;
  }
  async function wheelSpin(g) {
    if (wheel.spinning) return;
    const stake = takeStake("ws", g.name); if (!stake) return;
    const r = await host().fair("wheel");
    const out = C.wheelSettle(stake, r.r);
    wheel.spinning = true; wheel.last = null;
    host().recordPlay(g.id);
    // land the chosen slice under the pin: each slice is 360/n degrees, pin is at the top
    const n = C.WHEEL_SEGMENTS.length, slice = 360 / n;
    const target = 360 * 5 + (360 - (out.index * slice + slice / 2));
    const svg = $("#wsvg");
    const btn = $("[data-wspin]"); if (btn) btn.disabled = true;
    wheel.angle = Math.floor(wheel.angle / 360) * 360 + target;
    svg.style.transition = "transform 4.2s cubic-bezier(.12,.7,.15,1)";
    svg.style.transform = `rotate(${wheel.angle}deg)`;
    const done = () => {
      wheel.spinning = false; wheel.last = out;
      if (out.win) host().credit(out.payout, "casino", `${g.name} ${out.seg.label}`);
      refreshBal(); host().save();
      const i = $("#winfo"); if (i) i.textContent = out.win ? `Landed on ${out.seg.label}. Won ${money(out.payout)} pts!` : "Landed on 0x. Spin again.";
      const f = $("#wfair"); if (f) f.textContent = `Spin fixed from your seed and counter ${r.nonce} before the wheel moved.`;
      const b2 = $("[data-wspin]"); if (b2) b2.disabled = false;
      if (out.win) host().toast(`Won ${money(out.payout)} pts`);
    };
    wheel.doneTimer = setTimeout(done, root.__wbFastAnim ? 30 : 4300);
  }

  /* ================================================================== SLOTS
     Three reels. Each spin takes three fair numbers, one per reel. */
  const slot = { spinning: false, reels: ["🍒", "🍋", "🔔"], last: null };

  function slotHtml(g) {
    const rows = C.SLOT_SYMBOLS.map((s) =>
      `<div class="pt"><span>${s.s}${s.s}${s.s}</span><b>${s.three}x</b></div>`).join("");
    return `
      <div class="slotbox ${g.id}">
        <div class="reels" id="reels">${slot.reels.map((s, i) => `<div class="reel" id="reel${i}">${s}</div>`).join("")}</div>
        <div class="slotline"></div>
      </div>
      <div class="cinfo" id="sinfo">${slot.last ? (slot.last.win ? `${slot.last.why}. Won ${money(slot.last.payout)} pts!` : "No line. Try again.") : "Set a stake and spin."}</div>
      ${stakeBox("ss", 10)}
      <div class="cactions"><button class="cgo go" data-sspin="1" ${slot.spinning ? "disabled" : ""}>Spin<br><b>${money(readStakeSafe("ss"))}</b> pts</button></div>
      <details class="paytable"><summary>Paytable</summary>${rows}
        <div class="pt"><span>Pair on reels 1 and 2</span><b>0.5x to 7x</b></div>
        <div class="pt"><span>One cherry</span><b>0.75x</b></div></details>
      <div class="fairbox" id="sfair"></div>`;
  }
  async function slotSpin(g) {
    if (slot.spinning) return;
    const stake = takeStake("ss", g.name); if (!stake) return;
    const rs = [];
    let nonce = 0;
    for (let i = 0; i < 3; i++) { const r = await host().fair("slot" + i); rs.push(r.r); nonce = r.nonce; }
    const out = C.slotSettle(stake, rs);
    slot.spinning = true; slot.last = null;
    host().recordPlay(g.id);
    const btn = $("[data-sspin]"); if (btn) btn.disabled = true;
    const faces = C.SLOT_SYMBOLS.map((s) => s.s);
    let tick = 0;
    const timer = setInterval(() => {
      tick++;
      [0, 1, 2].forEach((i) => { if (tick < 8 + i * 6) { const el = $("#reel" + i); if (el) { el.textContent = faces[(tick * (i + 3)) % faces.length]; el.classList.add("spin"); } } });
      [0, 1, 2].forEach((i) => { if (tick === 8 + i * 6) { const el = $("#reel" + i); if (el) { el.textContent = out.reels[i]; el.classList.remove("spin"); } } });
      if (tick >= 8 + 2 * 6) {
        clearInterval(timer);
        slot.spinning = false; slot.reels = out.reels; slot.last = out;
        if (out.win) host().credit(out.payout, "casino", `${g.name} ${out.why}`);
        refreshBal(); host().save();
        const i = $("#sinfo"); if (i) i.textContent = out.win ? `${out.why}. Won ${money(out.payout)} pts!` : "No line. Try again.";
        const f = $("#sfair"); if (f) f.textContent = `Reels fixed from your seed and counter ${nonce} before they spun.`;
        const b2 = $("[data-sspin]"); if (b2) b2.disabled = false;
        if (out.win) host().toast(`Won ${money(out.payout)} pts`);
      }
    }, root.__wbFastAnim ? 1 : 90);
  }

  /* ================================================================== wiring */
  function renderGame(g) {
    const rootEl = $("#casinoRoot");
    if (g.kind === "chicken") return paintChicken(g);
    if (g.kind === "wheel") rootEl.innerHTML = shell(g, wheelHtml());
    if (g.kind === "slot") rootEl.innerHTML = shell(g, slotHtml(g));
  }
  function leave() {
    clearTimeout(wheel.doneTimer);
    // leaving mid-chicken forfeits the stake, same as walking away from a live round
    chick.on = false; chick.steps = 0; chick.over = false; wheel.spinning = false; slot.spinning = false;
  }
  function onClick(e) {
    const t = e.target;
    const g = C.GAMES.find((x) => x.id === UI().state.game);
    if (!g) return false;
    let el;
    if ((el = t.closest("[data-clvl]"))) { chick.level = el.dataset.clvl; paintChicken(g); return true; }
    if (t.closest("[data-chstart]")) { chickenStart(g); return true; }
    if (t.closest("[data-chstep]")) { chickenStep(g); return true; }
    if (t.closest("[data-chcash]")) { chickenCash(g); return true; }
    if (t.closest("[data-wspin]")) { wheelSpin(g); return true; }
    if (t.closest("[data-sspin]")) { slotSpin(g); return true; }
    if ((el = t.closest("[data-gstep]"))) {
      const [id, d] = el.dataset.gstep.split(":"); const inp = $("#" + id);
      inp.value = Math.max(C.LIMITS.MIN_STAKE, (Number(inp.value) || 0) + Number(d)); refreshLabels(); return true;
    }
    if ((el = t.closest("[data-gqs]"))) { const [id, v] = el.dataset.gqs.split(":"); $("#" + id).value = v; refreshLabels(); return true; }
    return false;
  }
  function refreshLabels() {
    const g = C.GAMES.find((x) => x.id === UI().state.game); if (!g) return;
    const set = (sel, id) => { const b = $(sel); if (b) { const s = b.querySelector("b"); if (s) s.textContent = money(readStakeSafe(id)); } };
    set("[data-chstart]", "chs"); set("[data-wspin]", "ws"); set("[data-sspin]", "ss");
  }
  document.addEventListener("click", (e) => { if (UI() && UI().state.__active && onClick(e)) e.stopPropagation(); }, true);
  document.addEventListener("input", (e) => { if (/^(chs|ws|ss)$/.test(e.target.id)) refreshLabels(); });

  root.WbCasinoGames = { renderGame, leave, state: { chick, wheel, slot },
    _t: { chickenStart, chickenStep, chickenCash, wheelSpin, slotSpin } };
})(typeof window !== "undefined" ? window : globalThis);
