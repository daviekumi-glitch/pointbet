/* The rules behind the BetMalawi onboarding: phone numbers, the 6-digit code, age and photos. */
global.localStorage = { getItem: () => null, setItem: () => {} };
global.crypto = require("crypto").webcrypto;
const O = require("./onboarding.js");
let pass = 0;
const ok = (m) => { pass++; console.log("PASS:", m); };
const fail = (m, g) => { console.error("FAIL:", m, g === undefined ? "" : "(" + g + ")"); process.exit(1); };
const eq = (a, b, m) => (a === b ? ok(m) : fail(m, JSON.stringify(a) + " vs " + JSON.stringify(b)));

// every way a person types the same Airtel number
["0991234567", "991234567", "+265991234567", "265 99 123 4567", "+265 99 123 4567", "099-123-4567", " 99 123 4567 "]
  .forEach((s) => eq(O.normalisePhone(s), "991234567", "accepts " + JSON.stringify(s)));
// things that must be refused
["", "12345", "99123456", "9912345678", "+27991234567", "abcdefghi", null, undefined, "0000"]
  .forEach((s) => eq(O.normalisePhone(s), null, "refuses " + JSON.stringify(s)));
eq(O.network("991234567"), "Airtel Money", "99 is Airtel");
eq(O.network("981234567"), "Airtel Money", "98 is Airtel");
eq(O.network("881234567"), "TNM Mpamba", "88 is TNM");
eq(O.network("891234567"), "TNM Mpamba", "89 is TNM");
eq(O.network("111234567"), "", "a landline is neither");
eq(O.pretty("991234567"), "+265 99 123 4567", "number is shown like the mockup");

// the code: always 6 digits, never starts with 0, and is not predictable
let bad = 0, seen = new Set();
for (let i = 0; i < 5000; i++) { const c = O.makeCode(); seen.add(c); if (!/^[1-9]\d{5}$/.test(c)) bad++; }
eq(bad, 0, "5000 codes are all six digits and never start with 0");
if (seen.size < 4500) fail("codes repeat too often", seen.size); ok("codes are varied (" + seen.size + " distinct in 5000)");
eq(O.makeCode(() => 0), "100000", "lowest code is 100000");
eq(O.makeCode(() => 0.999999), "999999", "highest code is 999999");
eq(O.codeOk("572319", "572319", 0).ok, true, "the right code is accepted");
eq(O.codeOk("572310", "572319", 0).ok, false, "a wrong code is refused");
eq(O.codeOk("5723", "572319", 0).ok, false, "a short code is refused");
eq(O.codeOk("57231a", "572319", 0).ok, false, "letters are refused");
eq(O.codeOk("", "572319", 0).ok, false, "an empty code is refused");
eq(O.codeOk("572319", "572319", 5).ok, false, "after five wrong tries even the right code is refused");
eq(O.codeOk("572319", "572319", 4).ok, true, "four wrong tries still allows the fifth");

// 18 or older, exactly on the birthday
eq(O.ageOk("2008-12-06", "2026-12-06"), true, "exactly 18 today is allowed");
eq(O.ageOk("2008-12-07", "2026-12-06"), false, "turning 18 tomorrow is not allowed");
eq(O.ageOk("2000-02-29", "2026-12-06"), true, "a leap day birthday works");
eq(O.ageOk("2010-01-01", "2026-12-06"), false, "a 16 year old is refused");
eq(O.ageOk("", "2026-12-06"), false, "no date is refused");
eq(O.ageOk("not a date", "2026-12-06"), false, "a junk date is refused");

// photos
eq(O.photoOk({ type: "image/jpeg", size: 2e6 }).ok, true, "a 2 MB JPG is fine");
eq(O.photoOk({ type: "image/png", size: 1e6 }).ok, true, "a PNG is fine");
eq(O.photoOk({ type: "application/pdf", size: 1e6 }).ok, false, "a PDF is refused");
eq(O.photoOk({ type: "image/jpeg", size: 7e6 }).ok, false, "a 7 MB photo is refused");
eq(O.photoOk(null).ok, false, "no file is refused");
console.log("\nALL ONBOARDING RULE CHECKS PASSED (" + pass + ")");
