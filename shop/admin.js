/* CLOTHES FOR ALL - the admin page the shop owner uses to change products.
   It edits products.json and publishes it to GitHub from the phone, so the live shop
   updates without a server. Everything here is plain DOM, so it can be tested in node. */
(function () {
  "use strict";

  const KEY = "cfa.admin.v1";          // repo settings and token, this phone only
  const PRODUCTS = "products.json";
  const CATS = ["Men", "Women", "Kids", "Shoes"];
  const KINDS = ["shirt", "tee", "dress", "jacket", "trouser", "shoe", "bag", "hat"];
  const TAGS = ["new", "sale", "latest"];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let state = { products: [], settings: {}, msg: "", bad: false };

  /* ------------------------------------------------------------ storage */
  function loadLocal() {
    try { state.settings = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { state.settings = {}; }
    return state.settings;
  }
  function saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(state.settings)); } catch {}
  }
  function saveProducts() {
    try { localStorage.setItem(KEY + ".products", JSON.stringify(state.products)); } catch {}
  }
  function loadSavedProducts() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY + ".products") || "null");
      if (Array.isArray(raw) && raw.length) { state.products = raw; return true; }
    } catch {}
    return false;
  }

  /* ------------------------------------------------------------- shapes */
  function blank() {
    return { id: "p" + Date.now().toString(36), name: "New product", brand: "", cat: "Men",
      kind: "tee", price: 10000, old: 0, rating: 4.5, tags: [], photo: "" };
  }
  function clean(list) {
    return list.map((p) => ({
      id: String(p.id || "p" + Math.random().toString(36).slice(2, 8)),
      name: String(p.name || "Untitled").trim(),
      brand: String(p.brand || "").trim(),
      cat: CATS.includes(p.cat) ? p.cat : "Men",
      kind: KINDS.includes(p.kind) ? p.kind : "tee",
      price: Math.max(0, Math.round(Number(p.price) || 0)),
      old: Math.max(0, Math.round(Number(p.old) || 0)),
      rating: Math.min(5, Math.max(0, Number(p.rating) || 4.5)),
      tags: (Array.isArray(p.tags) ? p.tags : []).filter((t) => TAGS.includes(t)),
      photo: String(p.photo || "").trim(),
    }));
  }
  const asFile = () => ({ updated: new Date().toISOString().slice(0, 10), products: clean(state.products) });

  /* --------------------------------------------------------------- view */
  function render() {
    const box = $("list"); if (!box) return;
    box.innerHTML = state.products.map((p, i) => `
      <div class="item" data-i="${i}">
        <div class="top"><b>${esc(p.name || "Untitled")}</b><span class="pill">${esc(p.cat)}</span>
          <button class="danger" data-act="del" data-i="${i}">Delete</button></div>
        <div class="row">
          <div><label>Name</label><input data-f="name" data-i="${i}" value="${esc(p.name)}"></div>
          <div><label>Brand</label><input data-f="brand" data-i="${i}" value="${esc(p.brand)}"></div>
        </div>
        <div class="row">
          <div><label>Price (MWK)</label><input data-f="price" data-i="${i}" type="number" value="${p.price}"></div>
          <div><label>Was price (0 for none)</label><input data-f="old" data-i="${i}" type="number" value="${p.old || 0}"></div>
        </div>
        <div class="row">
          <div><label>Category</label><select data-f="cat" data-i="${i}">
            ${CATS.map((c) => `<option${c === p.cat ? " selected" : ""}>${c}</option>`).join("")}</select></div>
          <div><label>Shape</label><select data-f="kind" data-i="${i}">
            ${KINDS.map((k) => `<option${k === p.kind ? " selected" : ""}>${k}</option>`).join("")}</select></div>
        </div>
        <div class="row">
          <div><label>Rating</label><input data-f="rating" data-i="${i}" type="number" step="0.1" min="0" max="5" value="${p.rating}"></div>
          <div><label>Tags</label><input data-f="tags" data-i="${i}" value="${(p.tags || []).join(",")}" placeholder="new,sale"></div>
        </div>
        <label>Photo link (leave empty to use the drawn shape)</label>
        <input data-f="photo" data-i="${i}" value="${esc(p.photo || "")}" placeholder="https://...">
      </div>`).join("") || `<p class="note">No products yet. Press Add a product.</p>`;

    const s = $("stats");
    if (s) {
      const prices = state.products.map((p) => p.price);
      s.innerHTML = `<span><b>${state.products.length}</b> products</span>`
        + (prices.length ? `<span>cheapest <b>MWK ${Math.min(...prices).toLocaleString("en-US")}</b></span>`
          + `<span>dearest <b>MWK ${Math.max(...prices).toLocaleString("en-US")}</b></span>` : "");
    }
    const m = $("msg"); if (m) { m.textContent = state.msg; m.className = "msg" + (state.bad ? " bad" : ""); }
    const fb = $("fb");
    if (fb) {
      let list = [];
      try { list = (JSON.parse(localStorage.getItem("cfa.v1") || "{}").feedback) || []; } catch {}
      fb.innerHTML = list.length
        ? list.slice().reverse().map((f) => `<div style="border-top:1px solid #f0dcae;padding:8px 0">
            <b>${esc((f.extra && f.extra.name) || "Shopper")}</b>
            <span style="color:#a08a63">${esc((f.extra && f.extra.contact) || "")}</span>
            <div>${esc(f.msg)}</div></div>`).join("")
        : "None yet. Feedback people send from the app is delivered to your WhatsApp or email; this list is only what was written on this phone.";
    }
  }

  /* -------------------------------------------------------------- GitHub */
  function apiPath() {
    const repo = ($("repo").value || "").trim();
    const branch = ($("branch").value || "main").trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Owner/repo looks wrong. Example: daviekumi-glitch/clothesforall");
    return { repo, branch };
  }
  async function ghGet(repo, branch, path) {
    const r = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${branch}`, {
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + ($("token").value || "").trim() },
    });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("GitHub said " + r.status + " when reading.");
    return r.json();
  }
  async function ghPut(repo, branch, path, content, message) {
    const cur = await ghGet(repo, branch, path).catch(() => null);
    const body = { message, content: btoa(unescape(encodeURIComponent(content))), branch };
    if (cur && cur.sha) body.sha = cur.sha;
    const r = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
      method: "PUT",
      headers: { Accept: "application/vnd.github+json", "Content-Type": "application/json",
        Authorization: "Bearer " + ($("token").value || "").trim() },
      body: JSON.stringify(body),
    });
    if (!r.ok) { const t = await r.text(); throw new Error("GitHub said " + r.status + ". " + t.slice(0, 120)); }
    return r.json();
  }

  async function publish() {
    try {
      const { repo, branch } = apiPath();
      if (!($("token").value || "").trim()) throw new Error("Add your GitHub token first.");
      const path = ($("path") && $("path").value) || PRODUCTS;
      const json = JSON.stringify(asFile(), null, 2) + "\n";
      await ghPut(repo, branch, path, json, "CLOTHES FOR ALL: update products from the admin page");
      state.msg = "Published. The shop will show these products on its next open."; state.bad = false;
      saveProducts();
    } catch (e) { state.msg = String(e.message || e); state.bad = true; }
    render();
  }
  async function pull() {
    try {
      const { repo, branch } = apiPath();
      const path = ($("path") && $("path").value) || PRODUCTS;
      const cur = await ghGet(repo, branch, path);
      if (!cur) throw new Error("No " + path + " in that repository yet.");
      const txt = decodeURIComponent(escape(atob(cur.content.replace(/\s/g, ""))));
      const d = JSON.parse(txt);
      state.products = clean(Array.isArray(d) ? d : d.products || []);
      saveProducts();
      state.msg = "Loaded " + state.products.length + " products from GitHub."; state.bad = false;
    } catch (e) { state.msg = String(e.message || e); state.bad = true; }
    render();
  }

  /* -------------------------------------------------------------- events */
  function wire() {
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      const act = b.dataset.act;
      if (act === "add") { state.products.push(blank()); saveProducts(); state.msg = ""; render(); }
      else if (act === "del") {
        const i = Number(b.dataset.i);
        state.products.splice(i, 1); saveProducts(); state.msg = "Removed. Publish to make it live."; render();
      } else if (act === "publish") publish();
      else if (act === "pull") pull();
      else if (act === "download") {
        const blob = new Blob([JSON.stringify(asFile(), null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = PRODUCTS; a.click();
        state.msg = "Downloaded. Put it in the repo if you cannot publish from here."; render();
      } else if (act === "upload") $("file").click();
    });

    document.addEventListener("input", (e) => {
      const el = e.target.closest("[data-f]"); if (!el) return;
      const i = Number(el.dataset.i), f = el.dataset.f;
      if (!state.products[i]) return;
      state.products[i][f] = f === "tags" ? String(el.value).split(",").map((t) => t.trim()).filter(Boolean)
        : f === "price" || f === "old" || f === "rating" ? Number(el.value) : el.value;
      saveProducts();
      if (f === "name" || f === "cat") render();
    });

    const file = $("file");
    if (file) file.addEventListener("change", async () => {
      const f = file.files && file.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        state.products = clean(Array.isArray(d) ? d : d.products || []);
        saveProducts(); state.msg = "Imported " + state.products.length + " products."; state.bad = false;
      } catch (err) { state.msg = "That file is not a products.json."; state.bad = true; }
      render();
    });

    ["repo", "branch", "token", "path"].forEach((id) => {
      const el = $(id); if (!el) return;
      el.value = state.settings[id] || "";
      el.addEventListener("input", () => { state.settings[id] = el.value; saveLocal(); });
    });
  }

  async function boot() {
    loadLocal();
    wire();
    if (!loadSavedProducts()) {
      try {
        const r = await fetch(PRODUCTS + "?v=" + Date.now(), { cache: "no-store" });
        const d = await r.json();
        state.products = clean(Array.isArray(d) ? d : d.products || []);
      } catch { state.products = []; }
    }
    render();
  }

  window.CFAAdmin = { state, clean, asFile, blank, render, boot };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
