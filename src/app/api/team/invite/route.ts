import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash } from "crypto";
import { prisma } from "@/lib/db";
import { requirePermission, isResponse } from "@/lib/session";
import { isRole } from "@/lib/permissions";

const INVITE_DAYS = 7;

/** Admin creates an invite. We have no email service, so the link is shown for the admin to send. */
export async function POST(req: NextRequest) {
  const auth = await requirePermission("manageWorkspace");
  if (isResponse(auth)) return auth;

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const role = body.role;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (!isRole(role)) return NextResponse.json({ error: "Role must be admin, member or viewer." }, { status: 400 });

  const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existing) {
    return NextResponse.json({ error: existing.merchantId === auth.merchantId ? "That person is already in this workspace." : "That email already has its own Recoverly account. One email can belong to one workspace for now." }, { status: 409 });
  }

  // Replace any earlier open invite for the same email.
  await prisma.invite.updateMany({ where: { merchantId: auth.merchantId, email: { equals: email, mode: "insensitive" }, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });

  const token = randomBytes(24).toString("base64url");
  const invite = await prisma.invite.create({
    data: {
      email, role, merchantId: auth.merchantId, invitedBy: auth.email,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000),
    },
  });
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") ?? req.nextUrl.origin;
  return NextResponse.json({ id: invite.id, link: `${origin}/signup?invite=${token}`, expiresInDays: INVITE_DAYS });
}
