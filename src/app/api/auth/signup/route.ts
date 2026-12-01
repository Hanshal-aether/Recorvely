import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { isRateLimited } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for") ?? "unknown";
    if (isRateLimited(`signup:${ip}`)) {
      return NextResponse.json({ error: "Too many attempts. Try again in a minute." }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const companyName = String(body.companyName ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const inviteToken = String(body.inviteToken ?? "");

    if (!email || !password || (!inviteToken && !companyName)) {
      return NextResponse.json({ error: "companyName, email, and password are required" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    const existing = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Joining through an invite: the token must be live and the email must match the one invited.
    if (inviteToken) {
      const invite = await prisma.invite.findUnique({ where: { tokenHash: createHash("sha256").update(inviteToken).digest("hex") } });
      if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) {
        return NextResponse.json({ error: "This invite link is invalid or has expired." }, { status: 400 });
      }
      if (invite.email.toLowerCase() !== email) {
        return NextResponse.json({ error: `This invite was sent to ${invite.email}. Use that email.` }, { status: 400 });
      }
      await prisma.$transaction([
        prisma.user.create({ data: { email, passwordHash, role: invite.role, merchantId: invite.merchantId } }),
        prisma.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } }),
      ]);
      return NextResponse.json({ merchantId: invite.merchantId, status: "joined" });
    }

    const merchant = await prisma.merchant.create({
      data: {
        name: companyName,
        users: { create: { email, passwordHash, role: "admin" } },
      },
    });

    return NextResponse.json({ merchantId: merchant.id, status: "created" });
  } catch (err) {
    console.error("signup failed", err);
    return NextResponse.json({ error: "Server problem, please try again in a moment." }, { status: 500 });
  }
}
