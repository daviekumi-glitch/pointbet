/* BetMalawi onboarding: welcome, phone login with a 6-digit code, and KYC with ID and selfie.
   DEMO ONLY. No SMS is sent: the code is generated on the phone and shown on screen, and the
   ID and selfie photos are kept on this device and never uploaded. Real SMS, real identity
   checks and the Malawi Gaming Board's rules come later, with a company account.        */
"use strict";
(function (root) {
  const KEY = "betmalawi.account.v1";
  const RESEND_SECONDS = 30;

  /* ---------------- rules, kept apart from the screens so they can be tested ---------------- */
  // Malawi mobile numbers: +265 then 9 digits starting 99, 98 (Airtel), 88, 89 (TNM), 1xx landline.
  // Accepts "0991234567", "991234567", "+265991234567", "265 99 123 4567".
  function normalisePhone(input) {
    let d = String(input || "").replace(/[^\d+]/g, "");
    if (d.startsWith("+")) d = d.slice(1);
    if (d.startsWith("265")) d = d.slice(3);
    else if (d.startsWith("0")) d = d.slice(1);
    return /^\d{9}$/.test(d) ? d : null;
  }
  function network(local9) {
    if (!local9) return "";
    if (/^(99|98)/.test(local9)) return "Airtel Money";
    if (/^(88|89)/.test(local9)) return "TNM Mpamba";
    return "";
  }
  function pretty(local9) { return "+265 " + local9.slice(0, 2) + " " + local9.slice(2, 5) + " " + local9.slice(5); }
  function makeCode(rand) {
    const r = rand ? rand() : crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    return String(Math.floor(r * 900000) + 100000);
  }
  function codeOk(entered, expected, tries) {
    if (tries >= 5) return { ok: false, why: "Too many tries. Ask for a new code." };
    if (!/^\d{6}$/.test(entered || "")) return { ok: false, why: "Enter all 6 digits." };
    return entered === expected ? { ok: true } : { ok: false, why: "That code is not right." };
  }
  // 18 or older, as the Gaming Board requires
  function ageOk(isoDate, today) {
    const b = new Date(isoDate), t = today ? new Date(today) : new Date();
    if (isNaN(b)) return false;
    let age = t.getFullYear() - b.getFullYear();
    if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) age--;
    return age >= 18;
  }
  function photoOk(file) {
    if (!file) return { ok: false, why: "Choose a photo." };
    if (!/^image\/(jpeg|png|webp)$/.test(file.type || "")) return { ok: false, why: "Use a JPG, PNG or WebP photo." };
    if (file.size > 6 * 1024 * 1024) return { ok: false, why: "That photo is over 6 MB." };
    return { ok: true };
  }
  const blank = () => ({ phone: "", stage: "welcome", verified: false, kyc: { status: "none" }, name: "", dob: "", createdAt: 0 });
  function load() { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return blank(); } }
  function persist(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} }

  /* ------------------------------------------------------------------ screens */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const flag = `<svg class="bm-flag" viewBox="0 0 60 40" aria-hidden="true"><rect width="60" height="13.4" fill="#111"/><rect y="13.3" width="60" height="13.4" fill="#ce1126"/><rect y="26.6" width="60" height="13.4" fill="#339e35"/><path d="M30 13 a8 8 0 0 1 8 0 H22 a8 8 0 0 1 8 0Z" fill="#ce1126"/></svg>`;
  const shield = `<svg class="bm-shield" viewBox="0 0 200 200" aria-hidden="true"><path d="M100 14 L170 40 V98 C170 142 140 172 100 188 C60 172 30 142 30 98 V40 Z" fill="none" stroke="#fff" stroke-width="7"/><circle cx="100" cy="98" r="34" fill="#fff"/><path d="M100 78 l11 8 -4 13 h-14 l-4 -13z M82 98 l9 -3 M118 98 l-9 -3" stroke="#15181c" stroke-width="3" fill="#15181c"/><circle cx="148" cy="142" r="24" fill="#4be37f"/><circle cx="148" cy="142" r="10" fill="none" stroke="#15181c" stroke-width="4"/></svg>`;

  const view = {
    welcome: () => `
      <div class="bm-screen">
        <h1 class="bm-h1">Welcome to BetMalawi ${flag}</h1>
        <p class="bm-sub">Bet safely. Play responsibly. All in one.</p>
        <div class="bm-art">${shield}</div>
        <button class="bm-btn primary" data-bm="go-login">Login with Phone Number</button>
        <button class="bm-btn ghost" data-bm="go-signup">Create Account / Sign Up</button>
        <p class="bm-fine">By continuing you agree to our Terms &amp; Privacy Policy</p>
        <p class="bm-links"><a href="#" data-bm="terms">Terms</a><a href="#" data-bm="privacy">Privacy Policy</a></p>
        <div class="bm-dots"><i class="on"></i><i></i><i></i><i></i><i></i></div>
        <p class="bm-demo">Demo build: points only, no real money.</p>
      </div>`,
    login: (s) => `
      <div class="bm-screen">
        <button class="bm-back" data-bm="back" aria-label="Back">&#8592;</button>
        <h1 class="bm-h1 center">${s.signup ? "Create Account" : "Login"}</h1>
        <p class="bm-sub center">Enter your phone number</p>
        <label class="bm-phone">
          <span class="bm-flagbox">${flag}</span>
          <span class="bm-phonebody"><b>Phone Number</b>
            <span class="bm-cc">+265</span>
            <input id="bmPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="99 123 4567" value="${esc(s.rawPhone || "")}" aria-label="Phone number"></span>
        </label>
        <p class="bm-err" id="bmErr" role="alert">${esc(s.err || "")}</p>
        <p class="bm-note">We will send a 6-digit OTP to this number for verification</p>
        <button class="bm-btn primary bm-bottom" data-bm="send-otp">Send OTP</button>
        <p class="bm-fine center">${s.signup ? "Already have an account?" : "Don't have an account?"}<br>
          <a href="#" data-bm="${s.signup ? "go-login" : "go-signup"}" class="bm-link">${s.signup ? "Login" : "Sign Up"}</a></p>
      </div>`,
    otp: (s) => `
      <div class="bm-screen">
        <button class="bm-back" data-bm="back" aria-label="Back">&#8592;</button>
        <h1 class="bm-h1 center">Verify Your Account</h1>
        <p class="bm-step">Step ${s.signup ? 2 : 1} &middot; OTP Verification</p>
        <div class="bm-boxes" id="bmBoxes">${[0, 1, 2, 3, 4, 5].map((i) => `<input class="bm-box" inputmode="numeric" maxlength="1" data-i="${i}" aria-label="Digit ${i + 1}">`).join("")}</div>
        <p class="bm-err" id="bmErr" role="alert">${esc(s.err || "")}</p>
        <p class="bm-fine center">We sent code to ${esc(pretty(s.local))} &middot;
          <button class="bm-resend" data-bm="resend" ${s.wait > 0 ? "disabled" : ""}>Resend${s.wait > 0 ? " in " + s.wait + "s" : ""}</button></p>
        <div class="bm-democode" id="bmDemoCode">Demo code: <b>${esc(s.code)}</b><small>No SMS is sent in this demo.</small></div>
        <button class="bm-btn primary bm-bottom" data-bm="verify">Verify</button>
      </div>`,
    kyc: (s) => `
      <div class="bm-screen">
        <h1 class="bm-h1 center">Verify Your Account</h1>
        <p class="bm-step">Step 3 &middot; KYC Verification</p>
        <label class="bm-field"><span>Full name (as on your ID)</span><input id="bmName" autocomplete="name" value="${esc(s.name || "")}"></label>
        <label class="bm-field"><span>Date of birth</span><input id="bmDob" type="date" value="${esc(s.dob || "")}"></label>
        <h2 class="bm-h2">Upload ID Document</h2>
        <div class="bm-drops">
          <label class="bm-drop ${s.idName ? "done" : ""}"><span class="bm-ico">&#129706;</span><b>National ID / Passport</b>
            <small>${s.idName ? esc(s.idName) : "Upload front of ID"}</small>
            <input id="bmId" type="file" accept="image/*" hidden></label>
          <label class="bm-drop ${s.selfieName ? "done" : ""}"><span class="bm-ico">&#128247;</span><b>Selfie for Verification</b>
            <small>${s.selfieName ? esc(s.selfieName) : "Upload selfie photo"}</small>
            <input id="bmSelfie" type="file" accept="image/*" capture="user" hidden></label>
        </div>
        <p class="bm-err" id="bmErr" role="alert">${esc(s.err || "")}</p>
        <button class="bm-btn primary" data-bm="submit-kyc">Submit for Verification</button>
        <p class="bm-lock">&#128274; Your photos stay on this phone in the demo. Real KYC is required by the Malawi Gaming Board before real money.</p>
      </div>`,
    legal: (s) => `
      <div class="bm-screen">
        <button class="bm-back" data-bm="back" aria-label="Back">&#8592;</button>
        <h1 class="bm-h1 center">${esc(s.title)}</h1>
        <div class="bm-legal">${s.body}</div>
      </div>`,
  };

  /* ------------------------------------------------------------- the flow */
  const ob = { acct: load(), s: {}, host: null, timer: 0, tries: 0 };
  const mount = () => document.getElementById("bmOnboard");
  const show = (name, extra) => {
    ob.s = Object.assign(ob.s, extra || {}); ob.s.view = name;
    const el = mount(); if (!el) return;
    el.hidden = false; document.body.classList.add("bm-open");
    el.innerHTML = view[name](ob.s);
    if (name === "otp") wireBoxes();
    if (name === "kyc") wireKyc();
  };
  function close() { const el = mount(); if (el) { el.hidden = true; el.innerHTML = ""; } document.body.classList.remove("bm-open"); clearInterval(ob.timer); if (ob.host && ob.host.done) ob.host.done(ob.acct); }
  function startTimer() {
    clearInterval(ob.timer); ob.s.wait = RESEND_SECONDS;
    ob.timer = setInterval(() => {
      ob.s.wait = Math.max(0, ob.s.wait - 1);
      const b = document.querySelector(".bm-resend");
      if (b) { b.disabled = ob.s.wait > 0; b.textContent = "Resend" + (ob.s.wait > 0 ? " in " + ob.s.wait + "s" : ""); }
      if (ob.s.wait <= 0) clearInterval(ob.timer);
    }, 1000);
  }
  function wireBoxes() {
    const boxes = [...document.querySelectorAll(".bm-box")];
    boxes.forEach((b, i) => {
      b.addEventListener("input", () => { b.value = b.value.replace(/\D/g, "").slice(-1); if (b.value && boxes[i + 1]) boxes[i + 1].focus(); });
      b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && boxes[i - 1]) boxes[i - 1].focus(); });
      b.addEventListener("paste", (e) => {
        const t = ((e.clipboardData || window.clipboardData).getData("text") || "").replace(/\D/g, "").slice(0, 6);
        if (!t) return; e.preventDefault(); t.split("").forEach((ch, k) => { if (boxes[k]) boxes[k].value = ch; });
        (boxes[Math.min(t.length, 5)] || boxes[5]).focus();
      });
    });
    if (boxes[0]) boxes[0].focus();
  }
  function wireKyc() {
    const pick = (id, key) => { const el = document.getElementById(id); if (el) el.addEventListener("change", () => {
      const f = el.files && el.files[0]; const ok = photoOk(f);
      if (!ok.ok) { ob.s.err = ok.why; ob.s[key + "File"] = null; ob.s[key + "Name"] = ""; }
      else { ob.s.err = ""; ob.s[key + "File"] = f; ob.s[key + "Name"] = f.name; }
      ob.s.name = (document.getElementById("bmName") || {}).value || ob.s.name; ob.s.dob = (document.getElementById("bmDob") || {}).value || ob.s.dob;
      show("kyc");
    }); };
    pick("bmId", "id"); pick("bmSelfie", "selfie");
  }
  function readerToDataUrl(file) {
    return new Promise((res) => {
      try { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(""); r.readAsDataURL(file); }
      catch { res(""); }     // an unreadable photo must never crash the flow
    });
  }
  // shrink a photo so it fits in the phone's small storage
  function shrink(dataUrl, max) {
    return new Promise((res) => {
      const img = new Image(); img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.7));
      }; img.onerror = () => res(""); img.src = dataUrl;
    });
  }

  async function onClick(e) {
    const t = e.target.closest("[data-bm]"); if (!t || !mount() || mount().hidden) return false;
    e.preventDefault(); const act = t.dataset.bm;
    if (act === "go-login") { show("login", { signup: false, err: "" }); return true; }
    if (act === "go-signup") { show("login", { signup: true, err: "" }); return true; }
    if (act === "back") { show(ob.s.view === "legal" ? ob.s.from || "welcome" : "welcome", { err: "" }); return true; }
    if (act === "terms" || act === "privacy") {
      show("legal", { from: "welcome", title: act === "terms" ? "Terms" : "Privacy Policy", body: act === "terms"
        ? "<p>This is a demo of BetMalawi. It uses play points only and holds no real money.</p><p>You must be 18 or older. Play responsibly.</p>"
        : "<p>In this demo your phone number, name and photos are kept on this phone only. Nothing is uploaded or shared.</p>" });
      return true;
    }
    if (act === "send-otp" || act === "resend") {
      const raw = act === "send-otp" ? (document.getElementById("bmPhone") || {}).value : ob.s.rawPhone;
      const local = normalisePhone(raw);
      if (!local) { ob.s.rawPhone = raw; show("login", { err: "Enter a valid Malawi number, like 99 123 4567." }); return true; }
      ob.s.rawPhone = raw; ob.s.local = local; ob.s.code = makeCode(); ob.tries = 0;
      ob.s.wait = RESEND_SECONDS;            // set before drawing, so the first paint already counts down
      show("otp", { err: "" }); startTimer(); return true;
    }
    if (act === "verify") {
      const entered = [...document.querySelectorAll(".bm-box")].map((b) => b.value).join("");
      const r = codeOk(entered, ob.s.code, ob.tries);
      if (!r.ok) { ob.tries++; const el = document.getElementById("bmErr"); if (el) el.textContent = r.why; return true; }
      ob.acct.phone = ob.s.local; ob.acct.verified = true; ob.acct.createdAt = ob.acct.createdAt || Date.now(); persist(ob.acct);
      clearInterval(ob.timer);
      if (ob.acct.kyc.status === "verified") return close(), true;
      show("kyc", { err: "", name: ob.acct.name, dob: ob.acct.dob }); return true;
    }
    if (act === "submit-kyc") {
      const name = (document.getElementById("bmName") || {}).value.trim(), dob = (document.getElementById("bmDob") || {}).value;
      ob.s.name = name; ob.s.dob = dob;
      if (name.split(/\s+/).filter(Boolean).length < 2) return show("kyc", { err: "Enter your first and last name." }), true;
      if (!ageOk(dob)) return show("kyc", { err: "You must be 18 or older." }), true;
      if (!ob.s.idFile || !ob.s.selfieFile) return show("kyc", { err: "Add both your ID and a selfie." }), true;
      const [idUrl, selfieUrl] = await Promise.all([readerToDataUrl(ob.s.idFile).then((u) => shrink(u, 900)), readerToDataUrl(ob.s.selfieFile).then((u) => shrink(u, 600))]);
      if (!idUrl || !selfieUrl) return show("kyc", { err: "We could not read one of the photos. Please choose them again." }), true;
      ob.acct.name = name; ob.acct.dob = dob;
      // demo: accepted at once. A real service would review the photos.
      ob.acct.kyc = { status: "verified", at: Date.now(), idPhoto: idUrl, selfie: selfieUrl, demo: true };
      persist(ob.acct); close(); return true;
    }
    return false;
  }

  function init(host) {
    ob.host = host || null; ob.acct = load();
    document.addEventListener("click", (e) => { onClick(e); });
    return api;
  }
  // true when the person still has to pass through the flow
  const needed = () => !(ob.acct.verified && ob.acct.kyc && ob.acct.kyc.status === "verified");
  const api = {
    init, show, needed, account: () => ob.acct, signOut() { ob.acct = blank(); persist(ob.acct); },
    start() { if (needed()) show(ob.acct.verified ? "kyc" : "welcome", { err: "" }); },
    // rules, exposed for tests
    normalisePhone, network, pretty, makeCode, codeOk, ageOk, photoOk,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WbOnboarding = api;
})(typeof window !== "undefined" ? window : globalThis);
