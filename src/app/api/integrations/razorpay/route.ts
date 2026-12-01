import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { requirePermission, isResponse } from "@/lib/session";
import { encryptSecret } from "@/lib/secretBox";

/**
 * Connect Razorpay without code. We make a private URL and a secret. The merchant pastes both
 * into Razorpay Dashboard > Account & Settings > Webhooks and ticks "payment.failed".
 * The secret is shown ONCE (we keep only an encrypted copy); connecting again makes a new pair.
 */
export async function POST(req: Request) {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;

  const webhookId = randomBytes(18).toString("base64url");
  const secret = "whsec_" + randomBytes(24).toString("base64url");
  await prisma.merchant.update({ where: { id: auth.merchantId }, data: { webhookId, webhookSecretEnc: encryptSecret(secret) } });

  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") ?? new URL(req.url).origin;
  return NextResponse.json({ url: `${origin}/api/webhooks/razorpay/${webhookId}`, secret, event: "payment.failed" });
}

export async function DELETE() {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;
  await prisma.merchant.update({ where: { id: auth.merchantId }, data: { webhookId: null, webhookSecretEnc: null } });
  return NextResponse.json({ connected: false });
}
