import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { failureQueue } from "@/lib/queue";
import { logAudit } from "@/lib/audit";
import { decryptSecret } from "@/lib/secretBox";
import { verifyRazorpaySignature, mapPaymentFailed } from "@/lib/razorpayWebhook";

export const dynamic = "force-dynamic";

/**
 * Razorpay calls this for each event the merchant ticked. Rules we follow (from Razorpay's docs):
 *  - read the RAW body (the signature is over exact bytes), so we use req.text() and parse after
 *  - verify X-Razorpay-Signature with the merchant's secret before trusting anything
 *  - answer 2xx quickly; Razorpay retries non-2xx for up to 24 hours
 * We save to the database FIRST, then queue. If the queue (Redis) is down we answer 503, so Razorpay
 * sends it again later, and the save is idempotent so nothing is doubled.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const raw = await req.text();
  if (raw.length > 200_000) return NextResponse.json({ error: "Too large" }, { status: 413 });

  try {
    const merchant = await prisma.merchant.findUnique({ where: { webhookId: params.id } });
    if (!merchant?.webhookSecretEnc) return NextResponse.json({ error: "Unknown webhook" }, { status: 404 });

    const ok = verifyRazorpaySignature(raw, req.headers.get("x-razorpay-signature"), decryptSecret(merchant.webhookSecretEnc));
    if (!ok) return NextResponse.json({ error: "Bad signature" }, { status: 400 });

    let event: any;
    try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: "Bad JSON" }, { status: 400 }); }

    const failed = mapPaymentFailed(event, merchant.id);
    if (!failed) return NextResponse.json({ ignored: event?.event ?? "unknown" }); // other events: acknowledge and move on

    const tx = await prisma.transaction.upsert({
      where: { merchantId_externalId: { merchantId: merchant.id, externalId: failed.externalId } },
      update: {},
      create: {
        merchantId: merchant.id,
        externalId: failed.externalId,
        customerId: failed.customerId,
        subscriptionId: failed.subscriptionId,
        amountPaise: failed.amountPaise,
        declineCode: failed.declineCode,
        declineMessage: failed.declineMessage,
        originalFailedAt: failed.originalFailedAt,
      },
    });
    await logAudit({ transactionId: tx.id, eventType: "ingested", payload: { source: "razorpay_webhook", externalId: failed.externalId, declineCode: failed.declineCode } });

    // jobId makes a repeat delivery a no-op while the first job still exists.
    await failureQueue.add("classify-and-resolve", { transactionId: tx.id }, { jobId: `tx_${tx.id}` });
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("razorpay webhook failed", err);
    return NextResponse.json({ error: "Temporary problem, please retry." }, { status: 503 });
  }
}
