import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuth, requirePermission, isResponse } from "@/lib/session";
import { can } from "@/lib/permissions";

export async function GET() {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [merchant, members, invites, me] = await Promise.all([
    prisma.merchant.findUnique({ where: { id: auth.merchantId } }),
    prisma.user.findMany({ where: { merchantId: auth.merchantId }, select: { id: true, email: true, role: true, totpEnabled: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    can(auth.role, "manageWorkspace")
      ? prisma.invite.findMany({ where: { merchantId: auth.merchantId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, email: true, role: true, expiresAt: true }, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
    prisma.user.findUnique({ where: { id: auth.userId }, select: { passwordHash: true, totpEnabled: true } }),
  ]);
  if (!merchant || !me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") ?? "";
  return NextResponse.json({
    workspace: { id: merchant.id, name: merchant.name },
    me: { id: auth.userId, email: auth.email, role: auth.role, totpEnabled: me.totpEnabled, usesPassword: !me.passwordHash.startsWith("oauth:") },
    members,
    invites,
    razorpay: {
      connected: Boolean(merchant.webhookId && merchant.webhookSecretEnc),
      url: merchant.webhookId && origin ? `${origin}/api/webhooks/razorpay/${merchant.webhookId}` : null,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;
  const { name } = await req.json().catch(() => ({}));
  const clean = String(name ?? "").replace(/\s+/g, " ").trim();
  if (clean.length < 2 || clean.length > 60) return NextResponse.json({ error: "Name must be 2 to 60 characters." }, { status: 400 });
  await prisma.merchant.update({ where: { id: auth.merchantId }, data: { name: clean } });
  return NextResponse.json({ name: clean });
}
