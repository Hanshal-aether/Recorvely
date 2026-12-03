import { NextRequest, NextResponse } from "next/server";
import { requirePermission, isResponse } from "@/lib/session";
import { prisma } from "@/lib/db";

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePermission("manageKeys");
  if (isResponse(auth)) return auth;
  const merchantId = auth.merchantId;

  // Load first and check ownership explicitly - never trust that an id
  // belongs to the caller just because they're logged in as someone.
  const key = await prisma.apiKey.findUnique({ where: { id: params.id } });

  if (!key || key.merchantId !== merchantId) {
    return NextResponse.json({ error: "Key not found" }, { status: 404 });
  }

  if (key.revokedAt) {
    return NextResponse.json({ status: "already_revoked" });
  }

  await prisma.apiKey.update({
    where: { id: params.id },
    data: { revokedAt: new Date() },
  });

  return NextResponse.json({ status: "revoked" });
}
