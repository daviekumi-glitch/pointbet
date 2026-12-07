/* CLOTHES FOR ALL - the shop assistant.
   It answers from the real catalogue and from the app's own rules, so it works with no
   internet and never invents a price. A hosted AI model can be plugged in later through
   CFA.assistant.setBrain() without touching the screens. */
(function () {
  "use strict";
  const C = window.CFA.catalog;
  const mwk = C.mwk;

  let brain = null;   // setBrain(fn) lets a real model answer first, with this as the fallback

  const money = (i, premium) => mwk(C.priceFor(i, premium));
  const line = (i, premium) => i.name + " - " + money(i, premium) + " (" + i.brand + ")";
  const list = (arr, premium, n) => arr.slice(0, n || 3).map((i) => line(i, premium)).join("\n");

  const sorted = (fn) => C.LIST.slice().sort(fn);

  function cheapest(premium) { return sorted((a, b) => a.price - b.price).slice(0, 3); }
  function dearest(premium) { return sorted((a, b) => b.price - a.price).slice(0, 3); }
  function newest() { return C.LIST.filter((i) => i.tags.includes("new")); }
  function latest() { return C.LIST.filter((i) => i.tags.includes("latest")); }

  const HOW = [
    "Here is how CLOTHES FOR ALL works:",
    "1. Sign in with Google, Facebook, Apple or your email.",
    "2. Browse Home, or tap New, Latest, Cheap or Expensive at the bottom.",
    "3. Tap a product to see it, then add it to your bag.",
    "4. Pay with Airtel Money, TNM Mpamba or card at checkout.",
    "5. Premium gives you 30% off every price: MWK 2,000 for a month, MWK 10,000 for a year, MWK 20,000 forever.",
  ].join("\n");

  function answer(question, opts) {
    const premium = !!(opts && opts.premium);
    const q = String(question || "").toLowerCase();

    if (!q.trim()) return "Ask me for the latest styles, the cheapest picks, or how the app works.";

    if (/how .*(work|use)|what can you do|help me use|guide/.test(q)) return HOW;

    if (/premium|discount|30%|subscription|mwk 2,?000|mwk 10,?000|mwk 20,?000/.test(q)) {
      return "Premium takes 30% off every product.\n" +
        "One month: MWK 2,000\nOne year: MWK 10,000\nForever: MWK 20,000\n" +
        (premium ? "You already have Premium, so the prices you see are already discounted." :
          "Open Premium from your Profile to subscribe.");
    }

    if (/deliver|shipping|send|post|courier/.test(q)) {
      return "Delivery: 1 to 3 days in Blantyre, Lilongwe, Mzuzu and Zomba, 3 to 7 days elsewhere in Malawi, and 7 to 21 days for worldwide orders. Delivery is free on orders over MWK 50,000.";
    }

    if (/pay|payment|airtel|mpamba|card|visa/.test(q)) {
      return "You can pay with Airtel Money, TNM Mpamba, Visa or Mastercard. Payment is taken at checkout, after you choose a size.";
    }

    if (/return|refund|exchange|size|fit/.test(q)) {
      return "Returns are free within 14 days if the item is unworn with its tag on. Every product page has a size guide, and if you are between sizes, take the larger one.";
    }

    if (/expensive|luxury|premium (dress|coat|item)|high end|best quality/.test(q)) {
      return "The most expensive pieces right now:\n" + list(dearest(premium), premium) +
        "\nSay 'show expensive' and I will open that screen.";
    }

    if (/cheap|affordable|budget|low price|under/.test(q)) {
      return "The best value right now:\n" + list(cheapest(premium), premium) +
        "\nEverything under MWK 15,000 is on the Cheap screen.";
    }

    if (/new|just in|arrived|fresh/.test(q)) {
      const n = newest();
      return n.length ? "Just in:\n" + list(n, premium, 4) : "Nothing new this week, check Latest.";
    }

    if (/latest|trend|popular|hot|style/.test(q)) {
      return "Trending this week:\n" + list(latest(), premium, 4);
    }

    if (/men|man|shirt|trouser|chino/.test(q)) {
      return "For men:\n" + list(C.LIST.filter((i) => i.cat === "Men"), premium, 4);
    }
    if (/women|woman|dress|blazer|handbag|bag/.test(q)) {
      return "For women:\n" + list(C.LIST.filter((i) => i.cat === "Women"), premium, 4);
    }
    if (/kid|child|baby|school/.test(q)) {
      return "For kids:\n" + list(C.LIST.filter((i) => i.cat === "Kids"), premium, 4);
    }
    if (/shoe|sneaker|trainer|sandal|boot/.test(q)) {
      return "Shoes:\n" + list(C.LIST.filter((i) => i.cat === "Shoes"), premium, 4);
    }

    // a real product name or a word from the catalogue
    const hits = C.search(C.LIST, q);
    if (hits.length && hits.length < C.LIST.length) {
      return "I found " + hits.length + ":\n" + list(hits, premium, 5);
    }

    return "I can help you find clothes by price, category or style, and explain how the app works.\n" +
      "Try: 'find latest fashion', 'find cheap products', 'find expensive designs', or 'how does this app work?'";
  }

  // the four buttons on the assistant screen
  const PROMPTS = [
    { label: "Find latest fashion", q: "find latest fashion" },
    { label: "Find cheap products", q: "find cheap products" },
    { label: "Find expensive designs", q: "find expensive designs" },
    { label: "How does this app work?", q: "how does this app work?" },
  ];

  async function reply(question, opts) {
    if (brain) {
      try {
        const out = await brain(question, opts);
        if (out) return out;
      } catch (e) { /* a model that is down must not break the shop */ }
    }
    return answer(question, opts);
  }

  window.CFA = window.CFA || {};
  window.CFA.assistant = { answer, reply, PROMPTS, setBrain: (fn) => { brain = fn; }, howItWorks: HOW };
})();
