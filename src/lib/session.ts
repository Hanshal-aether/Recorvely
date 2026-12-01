import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "./auth";
import { prisma } from "./db";
import { can, type Permission } from "./permissions";

export type AuthContext = { userId: string; email: string; merchantId: string; role: string; totpEnabled: boolean };

/**
 * The signed-in user, read from the DATABASE on every call (not just from the
 * login token). That way removing a teammate or changing their role takes
 * effect immediately instead of after their token expires.
 */
export async function getAuth(): Promise<AuthContext | null> {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  if (!u) return null;
  const uid = u.id as string | undefined;
  const email = (u.email as string | undefined)?.toLowerCase();
  const user = uid
    ? await prisma.user.findUnique({ where: { id: uid } })
    : email
      ? await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } })
      : null;
  if (!user) return null;
  return { userId: user.id, email: user.email, merchantId: user.merchantId, role: user.role, totpEnabled: user.totpEnabled };
}

/** Returns the auth context, or a ready-made error response. */
export async function requirePermission(permission: Permission): Promise<AuthContext | NextResponse> {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(auth.role, permission)) {
    return NextResponse.json({ error: "Your role does not allow this action." }, { status: 403 });
  }
  return auth;
}
export const isResponse = (x: unknown): x is NextResponse => x instanceof NextResponse;
