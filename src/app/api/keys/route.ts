import { NextRequest, NextResponse } from "next/server";
import { requirePermission, isResponse } from "@/lib/session";
import { prisma } from "@/lib/db";
import { generateApiKey } from "@/lib/apiKey";

export async function GET() {
  const auth = await requirePermission("read");
  if (isResponse(auth)) return auth;
  const merchantId = auth.merchantId;

  const keys = await prisma.apiKey.findMany({
    where: { merchantId },
    select: { id: true, keyPrefix: true, createdAt: true, lastUsedAt: true, revokedAt: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ keys });
}

export async function POST() {
  // Only admins create keys: a key can send data into the workspace.
  const auth = await requirePermission("manageKeys");
  if (isResponse(auth)) return auth;
  const merchantId = auth.merchantId;

  // The raw key is only ever returned here, at creation time. It is not
  // retrievable again - only the hash lives in the database from now on.
  const rawKey = await generateApiKey(merchantId);

  return NextResponse.json({ apiKey: rawKey, warning: "Save this now - it will not be shown again." });
}
