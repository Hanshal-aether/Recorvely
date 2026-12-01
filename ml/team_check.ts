import assert from "assert";
import { createHmac } from "crypto";
import { totpAt, verifyTotp, base32Encode, base32Decode, generateTotpSecret, newRecoveryCodes, hashRecoveryCode, otpauthUrl } from "../src/lib/totp";
import { encryptSecret, decryptSecret } from "../src/lib/secretBox";
import { can } from "../src/lib/permissions";
import { verifyRazorpaySignature, mapPaymentFailed } from "../src/lib/razorpayWebhook";

// --- TOTP: RFC 6238 Appendix B test vectors (SHA1, secret "12345678901234567890") ---
const secret = base32Encode(Buffer.from("12345678901234567890"));
const vectors: [number, string][] = [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"]];
for (const [t, want] of vectors) assert.equal(totpAt(secret, t * 1000), want, `RFC vector t=${t}`);
assert.equal(base32Decode(base32Encode(Buffer.from("hello world"))).toString(), "hello world");
const s = generateTotpSecret();
const now = Date.now();
assert(verifyTotp(s, totpAt(s, now), now));
assert(verifyTotp(s, totpAt(s, now - 30_000), now));       // one step of drift is allowed
assert(!verifyTotp(s, totpAt(s, now - 120_000), now));      // old code rejected
assert(!verifyTotp(s, "12345", now) && !verifyTotp(s, "abcdef", now));
assert(otpauthUrl(s, "a@b.com").startsWith("otpauth://totp/Recoverly%3Aa%40b.com?secret="));
const rc = newRecoveryCodes(); assert.equal(new Set(rc.plain).size, 8); assert.equal(rc.hashes[0], hashRecoveryCode(rc.plain[0].toUpperCase()));
console.log("totp ok (matches RFC 6238 vectors)");

// --- encryption round trip, tamper detection ---
process.env.NEXTAUTH_SECRET = "test-secret";
const box = encryptSecret("whsec_123");
assert.equal(decryptSecret(box), "whsec_123");
assert.notEqual(encryptSecret("whsec_123"), box);           // random IV each time
assert.throws(() => decryptSecret(box.slice(0, -4) + "AAAA"));
console.log("secretBox ok");

// --- roles ---
assert(can("admin", "manageWorkspace") && can("member", "import") && !can("member", "manageKeys") && !can("viewer", "import") && !can("nobody", "read"));
console.log("permissions ok");

// --- Razorpay webhook: signature + mapping (payload copied from Razorpay's docs) ---
const body = JSON.stringify({ entity: "event", event: "payment.failed", created_at: 1567610215, payload: { payment: { entity: {
  id: "pay_DEAU825sJlCbGa", amount: 50000, currency: "INR", status: "failed", order_id: "order_x", invoice_id: null, method: "netbanking",
  email: "someone@example.com", contact: "+911234567890", error_code: "BAD_REQUEST_ERROR", error_description: "Payment failed",
  error_source: "bank", error_step: "payment_authorization", error_reason: "payment_failed", created_at: 1567610214 } } } });
const sig = createHmac("sha256", "whsec").update(body).digest("hex");
assert(verifyRazorpaySignature(body, sig, "whsec"));
assert(!verifyRazorpaySignature(body, sig, "other") && !verifyRazorpaySignature(body + " ", sig, "whsec") && !verifyRazorpaySignature(body, null, "whsec"));
const m = mapPaymentFailed(JSON.parse(body), "salt")!;
assert.equal(m.externalId, "pay_DEAU825sJlCbGa"); assert.equal(m.amountPaise, 50000);
assert.equal(m.declineCode, "BAD_REQUEST_ERROR:payment_failed"); assert.equal(m.declineMessage, "Payment failed");
assert(m.customerId.startsWith("h_")); assert(!JSON.stringify(m).includes("someone@example.com") && !JSON.stringify(m).includes("1234567890"));
assert.equal(mapPaymentFailed({ event: "payment.captured" }, "s"), null);
console.log("razorpay webhook ok (no email/phone kept)");
