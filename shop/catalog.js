/* CLOTHES FOR ALL - the product list.
   Every item is sample stock: replace the name, price, photo and tags with your real
   products and the whole app follows. Prices are in Malawi kwacha (MWK). */
(function () {
  "use strict";

  // drawn garment shapes, so the shop looks like a shop before the real photos arrive
  const ART = {
    shirt:   { shape: "shirt",   hue: 36 },
    tee:     { shape: "tee",     hue: 22 },
    dress:   { shape: "dress",   hue: 46 },
    jacket:  { shape: "jacket",  hue: 28 },
    trouser: { shape: "trouser", hue: 40 },
    shoe:    { shape: "shoe",    hue: 32 },
    bag:     { shape: "bag",     hue: 44 },
    hat:     { shape: "hat",     hue: 18 },
  };

  const P = (id, name, brand, cat, kind, price, rating, tags) => ({
    id, name, brand, cat, kind, price, rating,
    tags: tags || [],
    art: ART[kind] || ART.tee,
    old: tags && tags.includes("sale") ? Math.round(price * 1.35 / 500) * 500 : 0,
  });

  const LIST = [
    P("p01", "Lagos Linen Shirt", "Kente & Co", "Men", "shirt", 28500, 4.6, ["new", "latest"]),
    P("p02", "Blantyre Classic Tee", "Nyasa Basics", "Men", "tee", 9500, 4.3, ["cheap", "latest"]),
    P("p03", "Zomba Slim Chinos", "Mulanje Made", "Men", "trouser", 34000, 4.4, []),
    P("p04", "Nkhotakota Wool Coat", "Sable Row", "Men", "jacket", 189000, 4.9, ["expensive"]),
    P("p05", "City Leather Sneakers", "Mzimba Step", "Shoes", "shoe", 62000, 4.7, ["latest"]),
    P("p06", "Market Day Sandals", "Mzimba Step", "Shoes", "shoe", 12500, 4.0, ["cheap"]),
    P("p07", "Silk Wrap Dress", "Chichewa Atelier", "Women", "dress", 245000, 4.9, ["expensive", "new"]),
    P("p08", "Sunrise Sundress", "Chichewa Atelier", "Women", "dress", 42000, 4.5, ["latest"]),
    P("p09", "Everyday Cotton Tee", "Nyasa Basics", "Women", "tee", 7500, 4.2, ["cheap"]),
    P("p10", "Tailored Wide Trousers", "Mulanje Made", "Women", "trouser", 38000, 4.4, ["new"]),
    P("p11", "Golden Hour Blazer", "Sable Row", "Women", "jacket", 155000, 4.8, ["expensive"]),
    P("p12", "Lake Shore Tote", "Kente & Co", "Women", "bag", 56000, 4.6, ["latest"]),
    P("p13", "Kids Sunny Tee", "Little Nyasa", "Kids", "tee", 5500, 4.1, ["cheap"]),
    P("p14", "Kids Play Shorts", "Little Nyasa", "Kids", "trouser", 6800, 4.0, ["cheap", "new"]),
    P("p15", "Kids Rain Jacket", "Little Nyasa", "Kids", "jacket", 19500, 4.5, ["latest"]),
    P("p16", "School Day Shoes", "Mzimba Step", "Kids", "shoe", 15000, 4.3, []),
    P("p17", "Sun Hat", "Kente & Co", "Women", "hat", 8500, 4.2, ["cheap"]),
    P("p18", "Formal Oxford Shirt", "Sable Row", "Men", "shirt", 45000, 4.6, ["sale"]),
    P("p19", "Denim Jacket", "Nyasa Basics", "Men", "jacket", 78000, 4.7, ["sale", "latest"]),
    P("p20", "Running Trainers", "Mzimba Step", "Shoes", "shoe", 95000, 4.8, ["expensive"]),
    P("p21", "Evening Clutch", "Chichewa Atelier", "Women", "bag", 135000, 4.8, ["expensive"]),
    P("p22", "Weekend Hoodie", "Nyasa Basics", "Men", "jacket", 26500, 4.4, ["new"]),
    P("p23", "Summer Sandals", "Mzimba Step", "Women", "shoe", 17500, 4.1, []),
    P("p24", "Baby Grow Set", "Little Nyasa", "Kids", "tee", 4200, 4.0, ["cheap", "new"]),
  ];

  const mwk = (n) => "MWK " + Number(n || 0).toLocaleString("en-US");

  // premium takes 30% off every price
  const priceFor = (item, premium) => Math.round((item.price * (premium ? 0.7 : 1)) / 100) * 100;

  const VIEWS = {
    all:       (l) => l,
    new:       (l) => l.filter((i) => i.tags.includes("new")),
    latest:    (l) => l.filter((i) => i.tags.includes("latest")),
    cheap:     (l) => l.slice().sort((a, b) => a.price - b.price).slice(0, 12),
    expensive: (l) => l.slice().sort((a, b) => b.price - a.price).slice(0, 12),
  };

  function search(list, q) {
    const t = String(q || "").trim().toLowerCase();
    if (!t) return list;
    return list.filter((i) =>
      (i.name + " " + i.brand + " " + i.cat + " " + i.kind + " " + i.tags.join(" ")).toLowerCase().includes(t));
  }

  window.CFA = window.CFA || {};
  // the shop owner edits products.json from the admin site; it replaces this built in list
  // when it can be reached, and this list stays as the fallback when the phone is offline
  function setList(items) {
    if (!Array.isArray(items) || !items.length) return false;
    LIST.length = 0;
    items.forEach((i) => LIST.push(Object.assign({ tags: [] }, i)));
    return true;
  }
  async function load(url) {
    try {
      const r = await fetch((url || "products.json") + "?v=" + Date.now(), { cache: "no-store" });
      if (!r.ok) return { ok: false, why: "http " + r.status };
      const d = await r.json();
      const items = Array.isArray(d) ? d : d.products;
      const ok = setList(items);
      return { ok, count: ok ? items.length : 0 };
    } catch (e) { return { ok: false, why: String(e && e.message || e) }; }
  }

  window.CFA.catalog = { LIST, VIEWS, mwk, priceFor, search, setList, load, CATS: ["All", "Men", "Women", "Kids", "Shoes"] };
})();
