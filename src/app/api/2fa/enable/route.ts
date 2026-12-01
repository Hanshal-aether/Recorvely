import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuth } from "@/lib/session";
import { verifyTotp, newRecoveryCodes } from "@/lib/totp";
import { decryptSecret } from "@/lib/secretBox";
import { isRateLimited } from "@/lib/rateLimit";

/** Step 2: the user types a code from their app. If it matches, 2FA turns on and recovery codes are shown once. */
export async function POST(req: NextRequest) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (isRateLimited(`2fa-enable:${auth.userId}`)) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });

  const { code } = await req.json().catch(() => ({}));
  const user = await prisma.user.findUnique({ where: { id: auth.userId } });
  if (!user?.totpSecretEnc) return NextResponse.json({ error: "Start setup first." }, { status: 400 });
  if (user.totpEnabled) return NextResponse.json({ error: "Already on." }, { status: 409 });
  if (!verifyTotp(decryptSecret(user.totpSecretEnc), String(code ?? ""))) {
    return NextResponse.json({ error: "That code did not match. Check the time on your phone and try the next code." }, { status: 400 });
  }
  const { plain, hashes } = newRecoveryCodes();
  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true, recoveryCodes: JSON.stringify(hashes) } });
  return NextResponse.json({ enabled: true, recoveryCodes: plain });
}
