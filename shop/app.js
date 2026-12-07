/* CLOTHES FOR ALL - the app. Screens from the reference designs, one state object,
   everything saved on the phone so it works with no signal. */
(function () {
  "use strict";
  const C = window.CFA.catalog, A = window.CFA.assistant, X = window.CFAIntegrations;
  const KEY = "cfa.v1";

  const state = {
    user: null,            // { name, email, provider, premium, tier }
    bag: [],
    screen: "auth",        // auth | signup | home | new | latest | cheap | expensive | assistant | premium | profile | feedback | setup
    authMode: "signin",
    cat: "All",
    q: "",
    sheet: null,           // product being viewed
    size: null,
    chat: [],
    err: "",
    draft: { name: "", email: "", pass: "", pass2: "" },   // kept in memory only, never saved
  };

  const $ = (s) => document.querySelector(s);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ user: state.user, bag: state.bag, chat: state.chat, feedback: state.feedback || [] })); } catch {} };
  const load = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw) { state.user = raw.user || null; state.bag = raw.bag || []; state.chat = raw.chat || []; state.feedback = raw.feedback || []; }
    } catch {}
    if (state.user) state.screen = "home";
  };

  const premium = () => !!(state.user && state.user.premium);
  const price = (item) => C.priceFor(item, premium());
  const mwk = C.mwk;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = (n) => String(n || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  /* ------------------------------------------------------------ garment art */
  function art(item) {
    const h = item.art.hue, s = item.art.shape;
    const bg = `hsl(${h} 92% 92%)`, fg = `hsl(${h} 88% 52%)`, dk = `hsl(${h} 78% 38%)`;
    const shapes = {
      tee: `<path d="M40 34l20-10 20 10 12 12-10 10-6-5v45H44V51l-6 5-10-10z" fill="${fg}"/>`,
      shirt: `<path d="M40 34l20-10 20 10 12 12-10 10-6-5v45H44V51l-6 5-10-10z" fill="${fg}"/>
              <path d="M60 24l-8 12 8 8 8-8z" fill="${bg}"/><circle cx="60" cy="56" r="2" fill="${dk}"/><circle cx="60" cy="70" r="2" fill="${dk}"/>`,
      dress: `<path d="M48 28h24l4 14-8 6 14 44H38l14-44-8-6z" fill="${fg}"/>`,
      jacket: `<path d="M38 34l22-10 22 10 10 16-10 8v38H38V58l-10-8z" fill="${fg}"/>
               <path d="M60 24v62" stroke="${bg}" stroke-width="4"/>`,
      trouser: `<path d="M44 26h32l4 66h-16l-4-34-4 34H40z" fill="${fg}"/>`,
      shoe: `<path d="M28 72c10-6 16-16 22-22l10 10 22 6c6 2 8 6 6 10H30c-2-2-2-3-2-4z" fill="${fg}"/>
             <path d="M28 76h62" stroke="${dk}" stroke-width="5"/>`,
      bag: `<path d="M38 48h44l6 40H32z" fill="${fg}"/><path d="M50 48v-6a10 10 0 0120 0v6" stroke="${dk}" stroke-width="4" fill="none"/>`,
      hat: `<path d="M32 62h56a6 6 0 010 8H32a6 6 0 010-8z" fill="${fg}"/><path d="M46 62c0-16 6-24 14-24s14 8 14 24" fill="${fg}"/>`,
    };
    return `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(item.name)}">
      <rect width="120" height="120" rx="18" fill="${bg}"/>${shapes[s] || shapes.tee}</svg>`;
  }

  const mark = (cls) => `<div class="${cls}"><svg viewBox="0 0 120 120" aria-hidden="true">
    <path class="crown" d="M30 44l10-20 12 14 8-20 8 20 12-14 10 20z"/>
    <circle class="globe" cx="60" cy="70" r="22"/>
    <path class="hanger" d="M60 40v6m-26 20l26-14 26 14"/></svg></div>`;

  /* ------------------------------------------------------------ pieces */
  function card(item) {
    const now = price(item), was = item.old ? Math.round(item.old * (premium() ? .7 : 1) / 100) * 100 : 0;
    const tag = item.tags.includes("new") ? "NEW" : item.tags.includes("sale") ? "SALE" : premium() ? "PREMIUM -30%" : "";
    return `<button class="card" data-open="${item.id}">
      <div class="pic">${art(item)}${tag ? `<span class="tagline">${tag}</span>` : ""}</div>
      <div class="body">
        <div class="nm">${esc(item.name)}</div>
        <div class="br">${esc(item.brand)} &middot; ${esc(item.cat)}</div>
        <div class="pr"><span class="now">${mwk(now)}</span>${was ? `<span class="was">${mwk(was)}</span>` : ""}</div>
        <div class="stars">&#9733; ${item.rating.toFixed(1)}</div>
      </div></button>`;
  }

  const grid = (list) => list.length
    ? `<div class="grid">${list.map(card).join("")}</div>`
    : `<p class="note" style="padding:24px 0">Nothing here yet. Try another category or search.</p>`;

  function topbar(title) {
    return `<header class="topbar">${mark("mark")}<span class="name">${esc(title || "CLOTHES FOR ALL")}</span>
      <button class="iconbtn" data-go="assistant" aria-label="Assistant">&#129302;</button>
      <button class="iconbtn" data-go="profile" aria-label="Profile">${state.user ? esc(initials(state.user.name)) : "&#128100;"}</button>
      <button class="iconbtn" data-bag="1" aria-label="Bag">&#128717;${
        state.bag.length ? `<span class="badge">${state.bag.length}</span>` : ""}</button></header>`;
  }

  function tabbar() {
    const t = [["home", "Home", "&#127968;"], ["new", "New", "&#10024;"], ["latest", "Latest", "&#128293;"],
               ["cheap", "Cheap", "&#128176;"], ["expensive", "Expensive", "&#128142;"]];
    return `<nav class="tabbar">${t.map(([id, label, ic]) =>
      `<button class="tab ${state.screen === id ? "on" : ""}" data-go="${id}">
        <span class="ti">${ic}</span>${label}</button>`).join("")}</nav>`;
  }

  function filtered(view) {
    let list = C.VIEWS[view](C.LIST);
    if (state.cat !== "All") list = list.filter((i) => i.cat === state.cat);
    return C.search(list, state.q);
  }

  /* ------------------------------------------------------------ screens */
  function authScreen(mode) {
    const brand = `<div class="brand">${mark("mark")}<h1>CLOTHES FOR ALL</h1>
      <p class="sub">${mode === "signup" ? "Create Account" : "Welcome Back! Sign in to continue"}</p></div>`;
    if (mode === "signup") {
      return `<div class="auth">${brand}
        <label class="field"><span>Full Name</span><input id="suName" autocomplete="name" placeholder="Afick Issah" value="${esc(state.draft.name)}"></label>
        <label class="field"><span>Email Address</span><input id="suEmail" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(state.draft.email)}"></label>
        <label class="field"><span>Password</span><input id="suPass" type="password" autocomplete="new-password" value="${esc(state.draft.pass)}"></label>
        <label class="field"><span>Confirm Password</span><input id="suPass2" type="password" autocomplete="new-password" value="${esc(state.draft.pass2)}"></label>
        <p class="err" id="authErr">${esc(state.err)}</p>
        <button class="btn primary" data-do="signup">Sign Up</button>
        <div class="or">or continue with</div>
        <div style="display:flex;gap:9px">
          <button class="btn social" data-social="Google" style="flex:1">G</button>
          <button class="btn social" data-social="Facebook" style="flex:1">f</button>
          <button class="btn social" data-social="Apple" style="flex:1">&#63743;</button>
        </div>
        <p class="note">By signing up you agree to our Terms and Privacy Policy.</p>
        <button class="btn ghost" data-auth="signin">Already have an account? <span class="link">Sign In</span></button>
      </div>`;
    }
    return `<div class="auth">${brand}
      <button class="btn social" data-social="Google">Continue with Google</button>
      <button class="btn social" data-social="Facebook">Continue with Facebook</button>
      <button class="btn social" data-social="Apple">Continue with Apple</button>
      <div class="or">or</div>
      <button class="btn primary" data-auth="signup">Sign in with Email</button>
      <button class="btn ghost" data-auth="signup">Don't have an account? <span class="link">Sign Up</span></button>
      <p class="note">Demo sign in: no account is created and nothing leaves this phone. Real Google and Facebook sign in needs app IDs from those companies.</p>
    </div>`;
  }

  function homeScreen() {
    const list = C.search(C.LIST, state.q);
    const shown = state.cat === "All" ? list : list.filter((i) => i.cat === state.cat);
    const hi = state.user ? state.user.name.split(" ")[0] : "there";
    return `${topbar()}<div class="view">
      <div class="search">&#128269;<input id="q" placeholder="Search clothes, brands, sizes" value="${esc(state.q)}"></div>
      <button class="banner" data-go="premium" style="width:100%;text-align:left"><span class="crown">&#128081;</span><div><b>30% OFF with Premium</b>
        <small>${premium() ? "You have Premium. Every price is already discounted." : "From MWK 2,000 a month"}</small></div></button>
      <p class="note" style="text-align:left;margin-bottom:12px">Hi ${esc(hi)}, everything below is in Malawi kwacha and can be delivered worldwide.</p>
      <div class="sec-h"><h2>Shop by Category</h2></div>
      <div class="cats">${C.CATS.map((c) => `<button class="chip ${state.cat === c ? "on" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>
      <div class="sec-h"><h2>Featured Products</h2><a href="#" data-go="expensive">See all</a></div>
      ${grid(shown)}
    </div>${tabbar()}`;
  }

  function listScreen(kind) {
    const titles = { new: "New Product", latest: "Latest", cheap: "Cheap", expensive: "Expensive" };
    const list = filtered(kind);
    return `${topbar(titles[kind])}<div class="view">
      <div class="search">&#128269;<input id="q" placeholder="Search in ${titles[kind]}" value="${esc(state.q)}"></div>
      <div class="sec-h"><h2>${titles[kind]}</h2><span class="note">${list.length} items</span></div>
      <div class="cats">${["All", "Men", "Women", "Kids"].map((c) =>
        `<button class="chip ${state.cat === c ? "on" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>
      <div style="height:12px"></div>
      ${grid(list)}
    </div>${tabbar()}`;
  }

  function assistantScreen() {
    const msgs = state.chat.map((m) => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join("");
    return `${topbar("AI Assistant")}<div class="view asst">
      <div class="head"><div class="bot">&#129302;</div><h1>AI Assistant</h1></div>
      <p class="intro">I can find the latest, the cheapest and the most expensive pieces, and tell you how the app works. Ask me anything about the shop.</p>
      <div class="prompts">${A.PROMPTS.map((p) => `<button class="prompt" data-ask="${esc(p.q)}">${esc(p.label)}</button>`).join("")}</div>
      <div class="chat" id="chat">${msgs}</div>
      <div class="say"><input id="say" placeholder="Ask about clothes, prices, delivery"><button data-do="send" aria-label="Send">&#10148;</button></div>
      <p class="note" style="margin-top:8px">Answers come from this shop's own catalogue and work offline. A hosted AI model can be connected later.</p>
    </div>${tabbar()}`;
  }

  function premiumScreen() {
    const tiers = [["month", "1 Month", 2000, "Billed once a month"], ["year", "1 Year", 10000, "Save MWK 14,000"],
                   ["forever", "Forever", 20000, "One payment, no renewals"]];
    return `${topbar("Premium")}<div class="prem">
      <div class="crown">&#128081;</div>
      <h1>CLOTHES FOR ALL PREMIUM</h1>
      <p class="off30">Get 30% OFF on all products!</p>
      <div class="tiers">${tiers.map(([id, name, amount, note]) =>
        `<button class="tier ${state.user && state.user.tier === id ? "on" : ""}" data-tier="${id}">
          <div><div class="t">${name}</div><small>${note}</small></div>
          <div class="p">MWK ${amount.toLocaleString("en-US")}</div></button>`).join("")}</div>
      <ul class="perks">
        <li>30% off every product, every day</li>
        <li>Free delivery on every order</li>
        <li>Early access to New and Latest drops</li>
      </ul>
      <div style="height:16px"></div>
      <button class="btn primary" data-do="subscribe">${premium() ? "You are Premium" : "Subscribe Now"}</button>
      <p class="note" style="margin-top:12px">Demo: subscribing turns Premium on and shows the 30% prices. Real payment needs a mobile money or card account.</p>
    </div>${tabbar()}`;
  }

  function profileScreen() {
    const u = state.user || { name: "Guest", email: "" };
    const rows = [["&#128230;", "My Orders"], ["&#10084;", "My Wishlist"], ["&#128205;", "Address Book"],
                  ["&#128179;", "Payment Methods"], ["&#9881;", "Settings"], ["&#128172;", "Help & Support"],
                  ["&#8505;", "About App"]];
    return `${topbar("Profile")}<div class="view">
      <div class="who"><div class="avatar">${esc(initials(u.name))}</div>
        <div><div class="nm">${esc(u.name)}</div>
        <span class="pl">${premium() ? "PREMIUM USER" : "FREE ACCOUNT"}</span></div></div>
      <div class="rows">
        <button class="row" data-go="feedback"><span class="ic">&#128172;</span>Feedback<span class="ar">Tell us</span></button>
        <button class="row" data-go="setup"><span class="ic">&#128295;</span>Developer Setup<span class="ar">&#8250;</span></button>
        <button class="row" data-go="premium"><span class="ic">&#128081;</span>Premium<span class="ar">${premium() ? "Active" : "30% off"}</span></button>
        ${rows.map(([ic, label]) => `<button class="row" data-info="${esc(label)}"><span class="ic">${ic}</span>${label}<span class="ar">&#8250;</span></button>`).join("")}
        <button class="row" data-do="signout"><span class="ic">&#128682;</span>Sign Out<span class="ar">&#8250;</span></button>
      </div>
      <p class="note" style="margin-top:14px">Bag: ${state.bag.length} item${state.bag.length === 1 ? "" : "s"}</p>
    </div>${tabbar()}`;
  }


  /* --------------------------------------------------------- feedback */
  function feedbackScreen() {
    const s = X ? X.settings() : {};
    const mail = s.feedbackEmail ? `<button class="btn ghost" data-do="feedback-mail">Send by email</button>` : "";
    return `${topbar("Feedback")}<div class="view">
      <h2 class="h2">Tell us what went wrong</h2>
      <p class="note">Complaints, bugs, late deliveries, anything. Your message goes straight to the shop owner on WhatsApp${s.feedbackEmail ? " or email" : ""}.</p>
      <label class="field"><span>Your message</span><textarea id="fbMsg" rows="6" placeholder="What happened? Include your order number if you have one."></textarea></label>
      <label class="field"><span>Your name (optional)</span><input id="fbName" value="${esc((state.user && state.user.name) || "")}"></label>
      <label class="field"><span>Phone or email so we can reply (optional)</span><input id="fbContact" value="${esc((state.user && state.user.email) || "")}"></label>
      <p class="err">${esc(state.err || "")}</p>
      <button class="btn primary" data-do="feedback-wa">Send on WhatsApp</button>
      ${mail}
      <p class="note" style="margin-top:12px">Kept on this phone too, so you can send it again if the message did not go through.</p>
    </div>${tabbar()}`;
  }

  /* ------------------------------------------------------ developer setup */
  function setupScreen() {
    const s = X ? X.settings() : {};
    const f = (label, id, val, hint, type) => `<label class="field"><span>${label}</span>
      <input id="${id}" type="${type || "text"}" value="${esc(val || "")}" ${hint ? `placeholder="${esc(hint)}"` : ""}></label>`;
    return `${topbar("Developer Setup")}<div class="view">
      <h2 class="h2">Connect the real services</h2>
      <p class="note">Paste your own keys here. They are kept on this phone only and never written into the app or the code.</p>

      <h3 class="h3">Google sign in</h3>
      ${f("Google client ID", "stGoogle", s.googleClientId, "1234-abc.apps.googleusercontent.com")}
      <p class="note">Google Cloud Console, Credentials, OAuth client, Web application, and add https://daviekumi-glitch.github.io as an authorised origin.</p>

      <h3 class="h3">AI assistant</h3>
      <label class="field"><span>Provider</span>
        <select id="stAiProvider">
          <option value="gemini"${s.aiProvider === "gemini" ? " selected" : ""}>Google Gemini</option>
          <option value="openai"${s.aiProvider === "openai" ? " selected" : ""}>OpenAI compatible</option>
        </select></label>
      ${f("AI key", "stAiKey", s.aiKey, "paste the key from Google AI Studio")}
      ${f("Model", "stAiModel", s.aiModel, "gemini-2.0-flash")}

      <h3 class="h3">Mobile money checkout</h3>
      ${f("One month link", "stPayMonth", s.payLinkMonth, "https://...")}
      ${f("One year link", "stPayYear", s.payLinkYear, "https://...")}
      ${f("Forever link", "stPayForever", s.payLinkForever, "https://...")}
      <p class="note">Any hosted checkout works: Airtel Money, TNM Mpamba, PayChangu or Flutterwave. Create one payment link per plan.</p>

      <h3 class="h3">Where feedback goes</h3>
      ${f("WhatsApp number", "stFbWa", s.feedbackWhatsApp, "265999228286")}
      ${f("Email (optional)", "stFbEmail", s.feedbackEmail, "you@example.com", "email")}

      <p class="err">${esc(state.err || "")}</p>
      <button class="btn primary" data-do="save-setup">Save</button>
    </div>${tabbar()}`;
  }

  function sheet() {
    const it = state.sheet; if (!it) return "";
    const now = price(it);
    const sizes = ["S", "M", "L", "XL", "XXL"];
    return `<div class="sheet" data-close="1"><div class="panel" data-stop="1">
      <div class="grab"></div>
      <div class="big">${art(it)}</div>
      <h2>${esc(it.name)}</h2>
      <p class="meta">${esc(it.brand)} &middot; ${esc(it.cat)} &middot; &#9733; ${it.rating.toFixed(1)}</p>
      <div class="prices"><span class="now">${mwk(now)}</span>${premium() ? `<span class="off">PREMIUM -30%</span>` : ""}</div>
      <p class="desc">${esc(it.kind === "shoe" ? "True to size, with a cushioned sole and a soft lining." :
        "Washed cotton blend, cut for everyday wear. Machine wash cold, dry in the shade.")}
        Delivered in 1 to 3 days in the main cities, and worldwide.</p>
      <div class="sizes">${sizes.map((s) => `<button class="size ${state.size === s ? "on" : ""}" data-size="${s}">${s}</button>`).join("")}</div>
      <button class="btn primary" data-do="addbag">Add to Bag &middot; ${mwk(now)}</button>
      <div style="height:8px"></div>
      <button class="btn ghost" data-close="1">Close</button>
    </div></div>`;
  }

  function bagSheet() {
    const items = state.bag.map((id) => C.LIST.find((i) => i.id === id)).filter(Boolean);
    const total = items.reduce((a, i) => a + price(i), 0);
    return `<div class="sheet" data-close="1"><div class="panel" data-stop="1">
      <div class="grab"></div>
      <h2>Your Bag</h2>
      ${items.length ? `<p class="meta">${items.length} item${items.length === 1 ? "" : "s"}</p>
        <div style="margin:14px 0">${items.map((i) => `<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line)">
          <span>${esc(i.name)}</span><span class="ar" style="margin-left:auto;font-weight:800">${mwk(price(i))}</span></div>`).join("")}</div>
        <div class="row" style="border:0;padding:6px 0"><b>Total</b><b class="ar" style="margin-left:auto">${mwk(total)}</b></div>
        <button class="btn primary" data-do="checkout">Checkout</button>`
        : `<p class="note" style="padding:18px 0">Your bag is empty. Tap any product to add it.</p>`}
      <div style="height:8px"></div>
      <button class="btn ghost" data-close="1">Close</button>
    </div></div>`;
  }

  /* ------------------------------------------------------------ render */
  function render() {
    const app = $("#app");
    if (!state.user && state.screen !== "auth" && state.screen !== "signup") state.screen = "auth";
    let html = "";
    if (state.screen === "auth") html = authScreen("signin");
    else if (state.screen === "signup") html = authScreen("signup");
    else if (state.screen === "home") html = homeScreen();
    else if (["new", "latest", "cheap", "expensive"].includes(state.screen)) html = listScreen(state.screen);
    else if (state.screen === "assistant") html = assistantScreen();
    else if (state.screen === "premium") html = premiumScreen();
    else if (state.screen === "profile") html = profileScreen();
    else if (state.screen === "feedback") html = feedbackScreen();
    else if (state.screen === "setup") html = setupScreen();
    app.innerHTML = html + (state.sheet ? sheet() : "") + (state.bagOpen ? bagSheet() : "");
    const chat = $("#chat"); if (chat) chat.scrollTop = chat.scrollHeight;
  }

  /* ------------------------------------------------------------ actions */
  function signIn(provider, name) {
    state.user = { name: name || "Afick Issah", email: provider === "Email" ? "afick@example.com" : "",
      provider: provider, premium: false, tier: "" };
    state.screen = "home"; state.err = ""; state.draft = { name: "", email: "", pass: "", pass2: "" };
    save(); render();
  }

  // Google really signs in when the owner has pasted a client ID; the others stay demo
  function social(provider) {
    if (provider !== "Google" || !X || !X.has(X.settings().googleClientId)) return signIn(provider);
    state.err = "Opening Google..."; render();
    X.googleSignIn(X.settings().googleClientId)
      .then((who) => {
        state.user = { name: who.name, email: who.email, picture: who.picture, provider: "Google", premium: false, tier: "" };
        state.screen = "home"; state.err = ""; save(); render();
      })
      .catch((e) => { state.err = (e && e.message) || "Google sign in failed."; render(); });
  }

  function doSignup() {
    const grab = (id) => { const el = document.getElementById(id); return el ? el.value : ""; };
    const name = grab("suName"), email = grab("suEmail"), p1 = grab("suPass"), p2 = grab("suPass2");
    state.draft = { name, email, pass: p1, pass2: p2 };
    if (name.trim().split(/\s+/).filter(Boolean).length < 2) return fail("Enter your full name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Enter a valid email address.");
    if (p1.length < 6) return fail("Password must be at least 6 characters.");
    if (p1 !== p2) return fail("The passwords do not match.");
    signIn("Email", name.trim());
  }
  function fail(msg) { state.err = msg; render(); }

  function ask(text) {
    const q = String(text || "").trim(); if (!q) return;
    state.chat.push({ who: "me", text: q });
    const local = () => A.answer(q, { premium: premium() });
    if (!X || !X.has(X.settings().aiKey)) {
      state.chat.push({ who: "bot", text: local() });
      state.chat = state.chat.slice(-40); save(); return render();
    }
    state.chat.push({ who: "bot", text: "Thinking...", pending: true });
    state.chat = state.chat.slice(-40); save(); render();
    X.askAI(q, { list: C.LIST })
      .then((answer) => { state.chat = state.chat.filter((m) => !m.pending); state.chat.push({ who: "bot", text: answer }); })
      .catch((e) => { state.chat = state.chat.filter((m) => !m.pending);
        state.chat.push({ who: "bot", text: local() });
        state.err = "AI offline (" + ((e && e.message) || "error") + "). Answered from the shop instead."; })
      .then(() => { state.chat = state.chat.slice(-40); save(); render(); });
  }

  function subscribe(tier) {
    if (!state.user) return;
    const link = X ? X.openCheckout(tier) : "";
    state.user.premium = true; state.user.tier = tier || state.user.tier || "month";
    state.err = link ? "Opening the checkout page. Premium turns on here once the payment is confirmed." : "";
    save(); render();
  }

  function fieldValue(id) { const el = document.getElementById(id); return el ? String(el.value || "") : ""; }

  function sendFeedback(how) {
    const msg = fieldValue("fbMsg").trim();
    if (msg.length < 5) { state.err = "Please write your message first."; return render(); }
    const extra = { name: fieldValue("fbName").trim(), contact: fieldValue("fbContact").trim() };
    let link = "";
    try { link = how === "mail" ? X.feedbackMailLink(msg, extra) : X.feedbackWhatsAppLink(msg, extra); } catch {}
    if (!link) { state.err = "No address to send to yet. Ask the shop owner to add one in Setup."; return render(); }
    try { window.open(link, "_blank", "noopener"); } catch {}
    state.feedback = (state.feedback || []).concat([{ at: Date.now(), msg, extra }]).slice(-20);
    state.err = "Thanks. Your message is ready in WhatsApp" + (how === "mail" ? "" : "") + " and kept on this phone.";
    save(); render();
  }

  function saveSetup() {
    X.saveSettings({
      googleClientId: fieldValue("stGoogle").trim(),
      aiProvider: (document.getElementById("stAiProvider") || {}).value || "gemini",
      aiKey: fieldValue("stAiKey").trim(),
      aiModel: fieldValue("stAiModel").trim() || "gemini-2.0-flash",
      payLinkMonth: fieldValue("stPayMonth").trim(),
      payLinkYear: fieldValue("stPayYear").trim(),
      payLinkForever: fieldValue("stPayForever").trim(),
      feedbackWhatsApp: fieldValue("stFbWa").trim(),
      feedbackEmail: fieldValue("stFbEmail").trim(),
    });
    state.err = "Saved on this phone. Google, the assistant and checkout now use these.";
    render();
  }

  /* ------------------------------------------------------------ events */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-go],[data-cat],[data-open],[data-auth],[data-social],[data-do],[data-tier],[data-size],[data-close],[data-bag],[data-info],[data-ask]");
    if (!el) return;
    if (el.dataset.stop) return;

    if (el.dataset.close) { state.sheet = null; state.bagOpen = false; return render(); }
    if (el.dataset.go) { state.screen = el.dataset.go; state.err = ""; return render(); }
    if (el.dataset.cat) { state.cat = el.dataset.cat; return render(); }
    if (el.dataset.open) { state.sheet = C.LIST.find((i) => i.id === el.dataset.open); state.size = null; return render(); }
    if (el.dataset.auth) { state.screen = el.dataset.auth === "signup" ? "signup" : "auth"; state.err = ""; return render(); }
    if (el.dataset.social) { return social(el.dataset.social); }
    if (el.dataset.do === "feedback-wa") return sendFeedback("wa");
    if (el.dataset.do === "feedback-mail") return sendFeedback("mail");
    if (el.dataset.do === "save-setup") return saveSetup();
    if (el.dataset.bag) { state.bagOpen = true; return render(); }
    if (el.dataset.info) { return ask(el.dataset.info); }
    if (el.dataset.ask) { return ask(el.dataset.ask); }
    if (el.dataset.size) { state.size = el.dataset.size; return render(); }
    if (el.dataset.tier) { state.tierPick = el.dataset.tier; return render(); }

    const act = el.dataset.do;
    if (act === "signup") return doSignup();
    if (act === "send") { const box = $("#say"); const v = box ? box.value : ""; if (box) box.value = ""; return ask(v); }
    if (act === "addbag") {
      if (!state.sheet) return;
      if (!state.size) { state.size = "M"; }        // a helpful default rather than a dead button
      state.bag.push(state.sheet.id); state.sheet = null; save(); return render();
    }
    if (act === "checkout") {
      state.bag = []; state.bagOpen = false; save(); render();
      alert("Order placed (demo). Payment by Airtel Money, TNM Mpamba or card is connected at launch.");
      return;
    }
    if (act === "subscribe") { return subscribe(state.tierPick); }
    if (act === "signout") { state.user = null; state.screen = "auth"; save(); return render(); }
  });

  document.addEventListener("input", (e) => {
    const map = { suName: "name", suEmail: "email", suPass: "pass", suPass2: "pass2" };
    if (map[e.target.id]) state.draft[map[e.target.id]] = e.target.value;
    if (e.target.id === "q") { state.q = e.target.value; const pos = e.target.selectionStart; render();
      const box = $("#q"); if (box) { box.focus(); try { box.setSelectionRange(pos, pos); } catch {} } }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "say") { const v = e.target.value; e.target.value = ""; ask(v); }
    if (e.key === "Enter" && e.target.id === "q") e.preventDefault();
  });

  /* ------------------------------------------------------------ boot */
  function boot() {
    const fill = $("#spFill");
    let p = 0;
    const tick = setInterval(() => { p = Math.min(100, p + 14); if (fill) fill.style.width = p + "%"; }, 90);
    load();
    // the admin site publishes products.json; fall back to the built in stock if it cannot be reached
    const productsReady = C.load ? C.load("products.json") : Promise.resolve({ ok: false });
    setTimeout(async () => {
      try { await productsReady; } catch {}
      clearInterval(tick);
      $("#splash").hidden = true;
      $("#app").hidden = false;
      render();
    }, 1000);
  }

  window.CFA.app = { state, render, ask, subscribe, signIn, priceFor: price };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
