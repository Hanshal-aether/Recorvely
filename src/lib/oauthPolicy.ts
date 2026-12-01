/**
 * Decides what to do when someone signs in with Google or Microsoft.
 * Pure function so it can be tested without a database (ml/oauth_check.ts).
 *
 * Why this exists: signing in "by email" is only safe if the provider has proven
 * the person owns that email. Google says so (email_verified). Microsoft work
 * accounts can carry an email the user typed themselves, which would let an
 * attacker sign in as someone else's existing account. So Microsoft never
 * links to an account that was created another way.
 *
 * OAuth-created accounts store passwordHash = "oauth:<provider>" (never a valid
 * bcrypt hash, so password login is impossible for them until they set one).
 */
export type OAuthDecision = "create" | "allow" | "deny" | "use-original-method";

export function decideOAuthSignIn(params: {
  provider: string;               // "google" | "azure-ad"
  emailVerified: boolean;         // only meaningful for google
  email: string | null | undefined;
  existingPasswordHash: string | null; // null = no account with this email
}): OAuthDecision {
  const { provider, emailVerified, email, existingPasswordHash } = params;
  if (!email) return "deny";
  if (provider === "google" && !emailVerified) return "deny";

  if (existingPasswordHash === null) return "create";

  if (provider === "google") return "allow"; // verified email -> same person
  // Microsoft: only sign back into an account Microsoft itself created.
  return existingPasswordHash === "oauth:azure-ad" ? "allow" : "use-original-method";
}
