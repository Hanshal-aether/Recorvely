import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission, isResponse } from "@/lib/session";

export async function DELETE(_: Request, { params }: { params: { id: string } }) {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;
  const r = await prisma.invite.updateMany({ where: { id: params.id, merchantId: auth.merchantId, acceptedAt: null }, data: { revokedAt: new Date() } });
  return r.count ? NextResponse.json({ revoked: true }) : NextResponse.json({ error: "Invite not found." }, { status: 404 });
}
