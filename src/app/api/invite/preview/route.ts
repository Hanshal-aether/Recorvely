import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { isRateLimited } from "@/lib/rateLimit";

/** Lets the signup page show "You were invited to X as a member" and lock the email field. */
export async function GET(req: NextRequest) {
  if (isRateLimited(`invite:${req.headers.get("x-forwarded-for") ?? "?"}`)) return NextResponse.json({ error: "Too many tries." }, { status: 429 });
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const invite = await prisma.invite.findUnique({
    where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    include: { merchant: { select: { name: true } } },
  });
  if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) {
    return NextResponse.json({ error: "This invite link is invalid or has expired. Ask your admin for a new one." }, { status: 404 });
  }
  return NextResponse.json({ email: invite.email, role: invite.role, workspace: invite.merchant.name });
}
