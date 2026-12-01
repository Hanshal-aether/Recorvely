import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { getAuth } from "@/lib/session";
import { isRateLimited } from "@/lib/rateLimit";

/**
 * DELETE { scope: "me" | "workspace", password?, confirm }
 *  - me:        removes your login. Blocked if you are the only admin of a workspace that still has other people.
 *  - workspace: admin only. Permanently removes the workspace, every member, all payments and the audit trail.
 * Password accounts must type their password. Google/Microsoft accounts must type DELETE.
 */
export async function DELETE(req: NextRequest) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (isRateLimited(`delete:${auth.userId}`)) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });

  const { scope, password, confirm } = await req.json().catch(() => ({}));
  if (scope !== "me" && scope !== "workspace") return NextResponse.json({ error: "scope must be me or workspace" }, { status: 400 });
  if (confirm !== "DELETE") return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });

  const user = await prisma.user.findUnique({ where: { id: auth.userId } });
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!user.passwordHash.startsWith("oauth:") && !(await bcrypt.compare(String(password ?? ""), user.passwordHash))) {
    return NextResponse.json({ error: "Wrong password." }, { status: 400 });
  }

  if (scope === "me") {
    if (user.role === "admin") {
      const others = await prisma.user.count({ where: { merchantId: user.merchantId, id: { not: user.id } } });
      const otherAdmins = await prisma.user.count({ where: { merchantId: user.merchantId, role: "admin", id: { not: user.id } } });
      if (others > 0 && otherAdmins === 0) {
        return NextResponse.json({ error: "You are the only admin. Make someone else an admin first, or delete the whole workspace." }, { status: 400 });
      }
      if (others === 0) return NextResponse.json({ error: "You are the only person here, so deleting yourself means deleting the workspace. Choose Delete workspace." }, { status: 400 });
    }
    await prisma.user.delete({ where: { id: user.id } });
    return NextResponse.json({ deleted: "account" });
  }

  if (user.role !== "admin") return NextResponse.json({ error: "Only an admin can delete the workspace." }, { status: 403 });
  const merchantId = user.merchantId;
  const ofThisWorkspace = { transaction: { merchantId } }; // a relation filter, so no giant id list
  // Children first, then parents. One transaction, so it is all-or-nothing.
  await prisma.$transaction([
    prisma.auditLog.deleteMany({ where: ofThisWorkspace }),
    prisma.retryAttempt.deleteMany({ where: ofThisWorkspace }),
    prisma.policyDecision.deleteMany({ where: ofThisWorkspace }),
    prisma.classification.deleteMany({ where: ofThisWorkspace }),
    prisma.correction.deleteMany({ where: { merchantId } }),
    prisma.transaction.deleteMany({ where: { merchantId } }),
    prisma.invite.deleteMany({ where: { merchantId } }),
    prisma.apiKey.deleteMany({ where: { merchantId } }),
    prisma.user.deleteMany({ where: { merchantId } }),
    prisma.merchant.delete({ where: { id: merchantId } }),
  ]);
  return NextResponse.json({ deleted: "workspace" });
}
