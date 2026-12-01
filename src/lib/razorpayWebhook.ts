import { createHmac, timingSafeEqual, createHash } from "crypto";

/**
 * Razorpay signs every webhook with HMAC-SHA256 (hex) of the RAW request body,
 * using the secret the merchant chose in their dashboard, and sends it in the
 * X-Razorpay-Signature header. Razorpay's own SDK does the same computation.
 */
export function verifyRazorpaySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signature.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

export type FailedPayment = {
  externalId: string;
  customerId: string;
  subscriptionId?: string;
  amountPaise: number;
  declineCode: string;
  declineMessage: string;
  originalFailedAt: Date;
};

/**
 * Turns a `payment.failed` webhook into our record. Name, email and phone are
 * deliberately NOT stored. Where a customer id is needed we use a salted hash
 * of the email so repeat failures can be grouped without keeping the email.
 */
export function mapPaymentFailed(event: any, salt: string): FailedPayment | null {
  if (event?.event !== "payment.failed") return null;
  const p = event?.payload?.payment?.entity;
  if (!p?.id || !Number.isFinite(p.amount) || p.amount <= 0) return null;

  const code = [p.error_code, p.error_reason].filter(Boolean).join(":") || "unknown";
  const message = String(p.error_description || p.error_reason || p.error_code || "Payment failed");
  const customer =
    p.customer_id ||
    (p.email ? "h_" + createHash("sha256").update(salt + String(p.email).toLowerCase()).digest("hex").slice(0, 16) : "unknown");

  return {
    externalId: String(p.id),
    customerId: String(customer),
    subscriptionId: p.invoice_id ? String(p.invoice_id) : undefined,
    amountPaise: Math.round(p.amount), // Razorpay amounts are already in paise
    declineCode: code.slice(0, 120),
    declineMessage: message.slice(0, 300),
    originalFailedAt: new Date((p.created_at ?? event.created_at ?? Date.now() / 1000) * 1000),
  };
}
