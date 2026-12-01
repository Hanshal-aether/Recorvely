import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission, isResponse } from "@/lib/session";
import { isRole } from "@/lib/permissions";

async function otherAdmins(merchantId: string, exceptUserId: string) {
  return prisma.user.count({ where: { merchantId, role: "admin", id: { not: exceptUserId } } });
}

/** Change someone's role. A workspace must always keep at least one admin. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;
  const { role } = await req.json().catch(() => ({}));
  if (!isRole(role)) return NextResponse.json({ error: "Role must be admin, member or viewer." }, { status: 400 });

  const target = await prisma.user.findFirst({ where: { id: params.id, merchantId: auth.merchantId } });
  if (!target) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  if (target.role === "admin" && role !== "admin" && (await otherAdmins(auth.merchantId, target.id)) === 0) {
    return NextResponse.json({ error: "Make someone else an admin first. A workspace needs at least one." }, { status: 400 });
  }
  await prisma.user.update({ where: { id: target.id }, data: { role } });
  return NextResponse.json({ role });
}

/** Remove someone from the workspace (their account and access are deleted). */
export async function DELETE(_: Request, { params }: { params: { id: string } }) {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;
  if (params.id === auth.userId) return NextResponse.json({ error: "To remove yourself, use Delete my account below." }, { status: 400 });
  const target = await prisma.user.findFirst({ where: { id: params.id, merchantId: auth.merchantId } });
  if (!target) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  await prisma.user.delete({ where: { id: target.id } });
  return NextResponse.json({ removed: true });
}
