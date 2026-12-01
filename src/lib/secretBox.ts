import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

/**
 * Encrypts small secrets we must be able to read back later (a 2FA secret, a
 * merchant's Razorpay webhook secret) with AES-256-GCM. Passwords and API keys
 * are different: those are hashed, never decryptable.
 *
 * The key comes from APP_ENCRYPTION_KEY (preferred) or falls back to
 * NEXTAUTH_SECRET. Changing the key makes existing secrets unreadable, so set
 * APP_ENCRYPTION_KEY once and keep it.
 */
function key(): Buffer {
  const material = process.env.APP_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
  if (!material) throw new Error("APP_ENCRYPTION_KEY or NEXTAUTH_SECRET must be set");
  return createHash("sha256").update(material).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}

export function decryptSecret(box: string): string {
  const [iv, tag, enc] = box.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}
