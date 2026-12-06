/* Shared by the test suites: a returning, verified person, as the app saves them. */
module.exports = {
  KEY: "betmalawi.account.v1",
  VALUE: JSON.stringify({ phone: "991234567", stage: "welcome", verified: true, name: "Test Player", dob: "1995-06-15",
    createdAt: 1, kyc: { status: "verified", at: 1, demo: true, idPhoto: "data:,x", selfie: "data:,x" } }),
};
