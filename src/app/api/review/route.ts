import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission, isResponse } from "@/lib/session";
import { logAudit } from "@/lib/audit";

const CATEGORIES = ["soft_decline", "hard_decline", "auth_failure", "risk_block"] as const;

/** Payments whose label we are least sure of, so a person's correction teaches the model the most. */
export async function GET() {
  const auth = await requirePermission("read");
  if (isResponse(auth)) return auth;

  const corrected = await prisma.correction.findMany({ where: { merchantId: auth.merchantId }, select: { transactionId: true } });
  const done = new Set(corrected.map((c) => c.transactionId));

  const txs = await prisma.transaction.findMany({
    where: { merchantId: auth.merchantId, classifications: { some: {} } },
    orderBy: { createdAt: "desc" },
    take: 150,
    include: { classifications: { orderBy: { createdAt: "desc" }, take: 1 } },
  });

  const items = txs
    .filter((t) => !done.has(t.id))
    .map((t) => {
      const c = t.classifications[0];
      return {
        transactionId: t.id, declineCode: t.declineCode, declineMessage: t.declineMessage,
        category: c.category as string, confidence: c.confidence, method: c.method, reasoning: c.reasoning,
      };
    })
    .sort((a, b) => Number(b.category === "unknown") - Number(a.category === "unknown") || a.confidence - b.confidence)
    .slice(0, 20);

  return NextResponse.json({ items, correctedCount: done.size });
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission("correct");
  if (isResponse(auth)) return auth;

  const { transactionId, category } = await req.json().catch(() => ({}));
  if (!CATEGORIES.includes(category)) return NextResponse.json({ error: "Pick one of the four categories." }, { status: 400 });

  // The merchantId filter is the tenant boundary: you can only correct your own payments.
  const tx = await prisma.transaction.findFirst({
    where: { id: String(transactionId ?? ""), merchantId: auth.merchantId },
    include: { classifications: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!tx || !tx.classifications[0]) return NextResponse.json({ error: "Payment not found." }, { status: 404 });

  const prev = tx.classifications[0].category as string;
  await prisma.correction.create({
    data: {
      merchantId: auth.merchantId, transactionId: tx.id, declineCode: tx.declineCode, declineMessage: tx.declineMessage,
      originalCategory: prev, correctedCategory: category, correctedBy: auth.email,
    },
  });
  await logAudit({ transactionId: tx.id, eventType: "corrected", payload: { from: prev, to: category, by: auth.email } });
  return NextResponse.json({ saved: true, changed: prev !== category });
}
