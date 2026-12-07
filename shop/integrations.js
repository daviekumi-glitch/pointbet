/* CLOTHES FOR ALL - the real integrations, kept apart from the screens so each can be tested.
   Nothing here holds a secret in the code: the shop owner pastes his own keys on his phone,
   they stay in this device's storage, and the app uses them from there. */
(function () {
  "use strict";

  const SKEY = "cfa.settings.v1";
  const DEFAULTS = {
    googleClientId: "",        // from Google Cloud Console, Web client, origin https://daviekumi-glitch.github.io
    aiProvider: "gemini",      // gemini | openai
    aiKey: "",                 // Google AI Studio key, or an OpenAI-compatible key
    aiModel: "gemini-2.0-flash",
    aiBase: "https://generativelanguage.googleapis.com/v1beta",
    payLinkMonth: "",          // hosted checkout links from Airtel Money / TNM Mpamba / PayChangu / Flutterwave
    payLinkYear: "",
    payLinkForever: "",
    feedbackWhatsApp: "265999228286",
    feedbackEmail: "",
  };

  function settings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SKEY) || "{}") || {}; } catch {}
    return Object.assign({}, DEFAULTS, saved);
  }
  function saveSettings(patch) {
    const next = Object.assign(settings(), patch || {});
    try { localStorage.setItem(SKEY, JSON.stringify(next)); } catch {}
    return next;
  }
  const has = (v) => typeof v === "string" && v.trim().length > 0;

  /* ---------------------------------------------------------------- Google */
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error("could not load " + src));
      document.head.appendChild(s);
    });
  }
  // the id_token is a signed JWT; we read the name and email it carries
  function decodeJwt(token) {
    try {
      const part = String(token).split(".")[1];
      const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
      const json = decodeURIComponent(atob(b64).split("").map((c) =>
        "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join(""));
      return JSON.parse(json);
    } catch { return null; }
  }

  // resolves with {name, email, picture} or throws with a message fit to show a person
  async function googleSignIn(clientId, mount) {
    if (!has(clientId)) throw new Error("No Google client ID yet. Add one in Setup.");
    await loadScript("https://accounts.google.com/gsi/client");
    if (!window.google || !window.google.accounts || !window.google.accounts.id) throw new Error("Google sign in did not load.");
    return new Promise((resolve, reject) => {
      let done = false;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (res) => {
          done = true;
          const p = decodeJwt(res && res.credential);
          if (!p || !p.email) return reject(new Error("Google did not return an account."));
          resolve({ name: p.name || p.email, email: p.email, picture: p.picture || "" });
        },
      });
      if (mount) {
        window.google.accounts.id.renderButton(mount, { theme: "outline", size: "large", width: 280, text: "continue_with" });
      } else {
        window.google.accounts.id.prompt();
      }
      setTimeout(() => { if (!done) reject(new Error("Google sign in was closed.")); }, 60000);
    });
  }

  /* ------------------------------------------------------------------- AI */
  function catalogueBrief(list) {
    const rows = (list || []).slice(0, 60).map((i) =>
      `${i.name} | ${i.cat} | ${i.brand} | MWK ${Number(i.price).toLocaleString("en-US")} | ${i.rating} stars`).join("\n");
    return "You are the shopping assistant inside CLOTHES FOR ALL, a clothes shop. Prices are in Malawi kwacha (MWK). "
      + "Answer in at most four short lines. Only recommend items from this stock list, quote their real prices, "
      + "and if something is not in stock say so plainly.\n\nSTOCK:\n" + rows;
  }

  async function askAI(question, opts) {
    const s = settings();
    if (!has(s.aiKey)) throw new Error("No AI key yet. Add one in Setup.");
    const system = catalogueBrief((opts && opts.list) || []);
    if (s.aiProvider === "openai") {
      const r = await fetch((s.aiBase || "https://api.openai.com/v1").replace(/\/$/, "") + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.aiKey.trim() },
        body: JSON.stringify({ model: s.aiModel || "gpt-4o-mini",
          messages: [{ role: "system", content: system }, { role: "user", content: question }], max_tokens: 300 }),
      });
      if (!r.ok) throw new Error("The AI service said " + r.status + ".");
      const d = await r.json();
      const t = d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
      if (!t) throw new Error("The AI sent an empty answer.");
      return t.trim();
    }
    const model = s.aiModel || "gemini-2.0-flash";
    const url = `${(s.aiBase || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "")}/models/${model}:generateContent?key=${encodeURIComponent(s.aiKey.trim())}`;
    const r = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: question }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 300 } }),
    });
    if (!r.ok) throw new Error("The AI service said " + r.status + ".");
    const d = await r.json();
    const t = d.candidates && d.candidates[0] && d.candidates[0].content
      && d.candidates[0].content.parts && d.candidates[0].content.parts.map((p) => p.text || "").join("");
    if (!t) throw new Error("The AI sent an empty answer.");
    return t.trim();
  }

  /* --------------------------------------------------------------- payment */
  function payLink(tier) {
    const s = settings();
    return ({ month: s.payLinkMonth, year: s.payLinkYear, forever: s.payLinkForever })[tier] || "";
  }
  // opens the shop's own checkout page for that plan; returns the link it used, or ""
  function openCheckout(tier) {
    const link = payLink(tier);
    if (!has(link)) return "";
    window.open(link, "_blank", "noopener");
    return link;
  }

  /* -------------------------------------------------------------- feedback */
  function feedbackText(msg, extra) {
    const s = settings();
    const who = (extra && extra.name) || "A shopper";
    const contact = (extra && extra.contact) || "no contact left";
    return `CLOTHES FOR ALL feedback\n\nFrom: ${who}\nContact: ${contact}\n\n${msg}`;
  }
  function feedbackWhatsAppLink(msg, extra) {
    const s = settings();
    return "https://wa.me/" + String(s.feedbackWhatsApp || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(feedbackText(msg, extra));
  }
  function feedbackMailLink(msg, extra) {
    const s = settings();
    if (!has(s.feedbackEmail)) return "";
    return "mailto:" + s.feedbackEmail + "?subject=" + encodeURIComponent("CLOTHES FOR ALL feedback")
      + "&body=" + encodeURIComponent(feedbackText(msg, extra));
  }

  window.CFAIntegrations = { settings, saveSettings, has, decodeJwt, googleSignIn, askAI, catalogueBrief,
    payLink, openCheckout, feedbackText, feedbackWhatsAppLink, feedbackMailLink, DEFAULTS };
})();
