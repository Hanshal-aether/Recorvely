import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { getAuth } from "@/lib/session";
import { generateTotpSecret, otpauthUrl } from "@/lib/totp";
import { encryptSecret } from "@/lib/secretBox";

/** Step 1 of turning on 2FA: make a secret and a QR code. Not active until /enable confirms a code. */
export async function POST() {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await prisma.user.findUnique({ where: { id: auth.userId } });
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.passwordHash.startsWith("oauth:")) {
    return NextResponse.json({ error: "You sign in with Google or Microsoft, which has its own two-step check. Turn it on in that account." }, { status: 400 });
  }
  if (user.totpEnabled) return NextResponse.json({ error: "Two-factor is already on." }, { status: 409 });

  const secret = generateTotpSecret();
  await prisma.user.update({ where: { id: user.id }, data: { totpSecretEnc: encryptSecret(secret), totpEnabled: false } });
  const qr = await QRCode.toDataURL(otpauthUrl(secret, user.email), { margin: 1, width: 220 });
  return NextResponse.json({ secret, qr });
}
