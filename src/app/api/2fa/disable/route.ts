import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { getAuth } from "@/lib/session";
import { verifyTotp, hashRecoveryCode } from "@/lib/totp";
import { decryptSecret } from "@/lib/secretBox";
import { isRateLimited } from "@/lib/rateLimit";

/** Turning 2FA off needs the password AND a current code (or a recovery code). */
export async function POST(req: NextRequest) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (isRateLimited(`2fa-disable:${auth.userId}`)) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });

  const { password, code } = await req.json().catch(() => ({}));
  const user = await prisma.user.findUnique({ where: { id: auth.userId } });
  if (!user?.totpEnabled || !user.totpSecretEnc) return NextResponse.json({ error: "Two-factor is not on." }, { status: 400 });
  if (!(await bcrypt.compare(String(password ?? ""), user.passwordHash))) return NextResponse.json({ error: "Wrong password." }, { status: 400 });

  const c = String(code ?? "").trim();
  const hashes: string[] = JSON.parse(user.recoveryCodes ?? "[]");
  const ok = verifyTotp(decryptSecret(user.totpSecretEnc), c) || hashes.includes(hashRecoveryCode(c));
  if (!ok) return NextResponse.json({ error: "Wrong authenticator or recovery code." }, { status: 400 });

  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecretEnc: null, recoveryCodes: null } });
  return NextResponse.json({ enabled: false });
}
