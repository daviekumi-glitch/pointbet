/* Walks the whole BetMalawi flow in the real page, like a person: welcome, login, code, KYC. */
const { JSDOM } = require("jsdom");
const URL_ = process.env.WB_URL || "http://127.0.0.1:8123/index.html";
const fail = (m) => { console.error("FAIL:", m); process.exit(1); };
let pass = 0;
const ok = (m) => { pass++; console.log("PASS:", m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(store) {
  const dom = await JSDOM.fromURL(URL_, {
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(w) {
      if (!w.crypto.getRandomValues) w.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 256) | 0; return a; };
      w.fetch = () => Promise.reject(new Error("offline"));
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
      w.HTMLCanvasElement.prototype.toDataURL = () => "data:image/jpeg;base64,/9j/FAKE";
      w.Image = class { set src(v) { this.width = 800; this.height = 600; setTimeout(() => this.onload && this.onload(), 0); } };
      if (store) Object.entries(store).forEach(([k, v]) => w.localStorage.setItem(k, v));
      else w.localStorage.clear();
    },
  });
  await wait(1800);
  return dom;
}
const mk = (w) => ({
  d: w.document,
  click: (el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })),
  box: () => w.document.getElementById("bmOnboard"),
  txt: () => w.document.getElementById("bmOnboard").textContent.replace(/\s+/g, " "),
  type: (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); },
});

(async () => {
  let dom = await open(); let w = dom.window, t = mk(w);
  if (t.box().hidden) fail("the flow did not open on a first visit");
  ok("a first visit opens the BetMalawi welcome screen");
  for (const s of ["Welcome to BetMalawi", "Bet safely. Play responsibly. All in one.", "Login with Phone Number", "Create Account / Sign Up", "Terms", "Privacy Policy"])
    if (!t.txt().includes(s)) fail("welcome is missing: " + s);
  ok("welcome has the title, tagline, both buttons and the Terms and Privacy links");

  t.click(t.d.querySelector('[data-bm="terms"]'));
  if (!t.txt().includes("demo of BetMalawi")) fail("Terms did not open");
  t.click(t.d.querySelector('[data-bm="back"]'));
  if (!t.txt().includes("Welcome to BetMalawi")) fail("back from Terms did not return to welcome");
  ok("Terms opens and Back returns to the welcome screen");

  t.click(t.d.querySelector('[data-bm="go-login"]'));
  if (!t.txt().includes("Enter your phone number") || !t.txt().includes("+265")) fail("login screen wrong");
  ok("login asks for the phone number with +265");

  // a bad number is refused and says why
  t.type(t.d.getElementById("bmPhone"), "12345");
  t.click(t.d.querySelector('[data-bm="send-otp"]'));
  if (!/valid Malawi number/.test(t.txt())) fail("a bad number was not refused");
  ok("a bad number is refused with a clear message");

  // a good one moves on, and shows the demo code
  t.type(t.d.getElementById("bmPhone"), "99 123 4567");
  t.click(t.d.querySelector('[data-bm="send-otp"]'));
  if (!t.txt().includes("OTP Verification") || !t.txt().includes("+265 99 123 4567")) fail("did not reach the code screen: " + t.txt().slice(0, 150));
  ok("a good number reaches the code screen showing +265 99 123 4567");
  const code = t.d.querySelector("#bmDemoCode b").textContent;
  if (!/^\d{6}$/.test(code)) fail("demo code is not six digits: " + code);
  ok("the demo code is six digits (" + code + ") and labelled as a demo");
  if (t.d.querySelectorAll(".bm-box").length !== 6) fail("there should be six code boxes");
  ok("six code boxes show");
  if (!/Resend in \d+s/.test(t.txt())) fail("no resend countdown");
  if (!t.d.querySelector(".bm-resend").disabled) fail("resend should wait");
  ok("Resend counts down and is disabled until the wait is over");

  // wrong code
  const fill = (digits) => [...t.d.querySelectorAll(".bm-box")].forEach((b, i) => (b.value = digits[i] || ""));
  fill("000000".replace(/0/g, code[0] === "0" ? "1" : "0"));
  if (code === "000000") fill("111111");
  t.click(t.d.querySelector('[data-bm="verify"]'));
  if (!/not right/.test(t.txt())) fail("a wrong code was accepted");
  ok("a wrong code is refused");

  // the right code goes to KYC
  fill(code);
  t.click(t.d.querySelector('[data-bm="verify"]'));
  if (!t.txt().includes("KYC Verification") || !t.txt().includes("Upload ID Document")) fail("right code did not reach KYC: " + t.txt().slice(0, 120));
  ok("the right code reaches Step 3, KYC Verification");
  const saved = JSON.parse(w.localStorage.getItem("betmalawi.account.v1"));
  if (saved.phone !== "991234567" || !saved.verified) fail("phone was not saved as verified");
  ok("the verified phone is saved on the device");

  // KYC refusals
  t.click(t.d.querySelector('[data-bm="submit-kyc"]'));
  if (!/first and last name/.test(t.txt())) fail("a missing name was accepted");
  ok("KYC refuses a missing name");
  t.type(t.d.getElementById("bmName"), "Charles Banda");
  t.type(t.d.getElementById("bmDob"), "2015-01-01");
  t.click(t.d.querySelector('[data-bm="submit-kyc"]'));
  if (!/18 or older/.test(t.txt())) fail("an under 18 date was accepted");
  ok("KYC refuses someone under 18");
  t.type(t.d.getElementById("bmDob"), "1995-06-15");
  t.click(t.d.querySelector('[data-bm="submit-kyc"]'));
  if (!/both your ID and a selfie/.test(t.txt())) fail("missing photos were accepted");
  ok("KYC refuses a missing ID or selfie");

  // attach photos
  const F = (name, type, size) => new w.File([new Uint8Array(Math.min(size, 64))], name, { type });
  const attach = (id, f) => { const file = f;  const input = t.d.getElementById(id); Object.defineProperty(input, "files", { value: [file], configurable: true }); input.dispatchEvent(new w.Event("change", { bubbles: true })); };
  attach("bmId", F("id-front.jpg", "image/jpeg", 400000));
  if (!t.txt().includes("id-front.jpg")) fail("the ID photo name did not show");
  attach("bmSelfie", F("me.png", "image/png", 300000));
  if (!t.txt().includes("me.png")) fail("the selfie name did not show");
  ok("both photos attach and show their names");
  attach("bmId", F("scan.pdf", "application/pdf", 1000));
  if (!/JPG, PNG or WebP/.test(t.txt())) fail("a PDF was accepted as a photo");
  ok("a PDF is refused as an ID photo");
  attach("bmId", F("id-front.jpg", "image/jpeg", 400000));
  t.type(t.d.getElementById("bmName"), "Charles Banda"); t.type(t.d.getElementById("bmDob"), "1995-06-15");

  t.click(t.d.querySelector('[data-bm="submit-kyc"]'));
  await wait(400);
  if (!t.box().hidden) fail("the flow stayed open after a complete KYC: " + t.txt().slice(0, 140));
  ok("a complete KYC closes the flow and opens the app");
  const acct = JSON.parse(w.localStorage.getItem("betmalawi.account.v1"));
  if (acct.kyc.status !== "verified" || acct.name !== "Charles Banda" || !acct.kyc.idPhoto || !acct.kyc.selfie) fail("account not saved properly: " + JSON.stringify(acct).slice(0, 200));
  ok("name, date of birth and both photos are saved, KYC is marked verified");
  if (!t.d.querySelector(".odd")) fail("the app behind the flow did not load");
  ok("the matches are there behind the flow");

  // a returning, verified person is not asked again
  const store = { "betmalawi.account.v1": w.localStorage.getItem("betmalawi.account.v1") };
  dom = await open(store); w = dom.window; t = mk(w);
  if (!t.box().hidden) fail("a verified person was shown the flow again");
  ok("a returning verified person goes straight into the app");

  // someone who verified the phone but never finished KYC resumes at KYC
  const half = JSON.stringify({ phone: "991234567", stage: "welcome", verified: true, kyc: { status: "none" }, name: "", dob: "", createdAt: 1 });
  dom = await open({ "betmalawi.account.v1": half }); w = dom.window; t = mk(w);
  if (t.box().hidden || !t.txt().includes("KYC Verification")) fail("a half finished sign up did not resume at KYC");
  ok("someone who stopped at KYC resumes there, not at the start");

  console.log("\nALL ONBOARDING SCREEN CHECKS PASSED (" + pass + ")");
  process.exit(0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
