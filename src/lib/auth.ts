import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import AzureADProvider from "next-auth/providers/azure-ad";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { decideOAuthSignIn } from "./oauthPolicy";
import { verifyTotp, hashRecoveryCode } from "./totp";
import { decryptSecret } from "./secretBox";
import { isRateLimited } from "./rateLimit";

const findByEmail = (email: string) =>
  prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });

// Dashboard auth is deliberately separate from API key auth (apiKey.ts).
export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        totp: { label: "Authenticator code", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        // Case-insensitive match so "Test@x.com" and "test@x.com" are the same account.
        const user = await prisma.user.findFirst({
          where: { email: { equals: credentials.email.trim(), mode: "insensitive" } },
        });
        if (!user) return null;

        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

        // Second step, only for people who turned on 2FA. The password was
        // already right here, so asking for the code reveals nothing to a guesser.
        if (user.totpEnabled && user.totpSecretEnc) {
          const code = String((credentials as any).totp ?? "").trim();
          if (!code) throw new Error("TOTP_REQUIRED");
          if (isRateLimited(`totp:${user.id}`)) throw new Error("TOO_MANY_ATTEMPTS");
          let ok = false;
          try { ok = verifyTotp(decryptSecret(user.totpSecretEnc), code); } catch { ok = false; }
          if (!ok) {
            // A recovery code works once, then is removed.
            const hashes: string[] = JSON.parse(user.recoveryCodes ?? "[]");
            const h = hashRecoveryCode(code);
            if (hashes.includes(h)) {
              await prisma.user.update({ where: { id: user.id }, data: { recoveryCodes: JSON.stringify(hashes.filter((x) => x !== h)) } });
              ok = true;
            }
          }
          if (!ok) throw new Error("TOTP_INVALID");
        }

        return {
          id: user.id,
          email: user.email,
          merchantId: user.merchantId,
          role: user.role,
        } as any;
      },
    }),
    // Google and Microsoft appear only when their keys are set, so the app
    // keeps working without them.
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [GoogleProvider({
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        })]
      : []),
    ...(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET
      ? [AzureADProvider({
          clientId: process.env.AZURE_AD_CLIENT_ID,
          clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
          tenantId: process.env.AZURE_AD_TENANT_ID ?? "common",
        })]
      : []),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!account || account.provider === "credentials") return true;

      const email = (user.email ?? "").trim().toLowerCase();
      const existing = email ? await findByEmail(email) : null;
      const decision = decideOAuthSignIn({
        provider: account.provider,
        emailVerified: Boolean((profile as any)?.email_verified),
        email,
        existingPasswordHash: existing ? existing.passwordHash : null,
      });

      if (decision === "deny") return false;
      if (decision === "use-original-method") return "/login?error=OAuthAccountNotLinked";
      if (decision === "create") {
        // A verified Google email that matches a pending invite joins that
        // workspace instead of getting a new one.
        if (account.provider === "google") {
          const tokenless = await prisma.invite.findFirst({
            where: { email: { equals: email, mode: "insensitive" }, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
            orderBy: { createdAt: "desc" },
          });
          if (tokenless) {
            await prisma.$transaction([
              prisma.user.create({ data: { email, passwordHash: `oauth:${account.provider}`, role: tokenless.role, merchantId: tokenless.merchantId } }),
              prisma.invite.update({ where: { id: tokenless.id }, data: { acceptedAt: new Date() } }),
            ]);
            return true;
          }
        }
        const label = (user.name || email.split("@")[0]).trim();
        await prisma.merchant.create({
          data: {
            name: `${label}'s workspace`,
            users: { create: { email, passwordHash: `oauth:${account.provider}`, role: "admin" } },
          },
        });
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user) {
        if (account && account.provider !== "credentials") {
          // OAuth profiles have no merchantId; load ours from the database.
          const db = await findByEmail((user.email ?? "").trim().toLowerCase());
          token.uid = db?.id;
          token.merchantId = db?.merchantId;
          token.role = db?.role;
        } else {
          token.uid = (user as any).id;
          token.merchantId = (user as any).merchantId;
          token.role = (user as any).role;
        }
      }
      return token;
    },
    async session({ session, token }) {
      (session.user as any).id = token.uid;
      (session.user as any).merchantId = token.merchantId;
      (session.user as any).role = token.role;
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
