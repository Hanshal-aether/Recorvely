import assert from "assert";
import { decideOAuthSignIn as d } from "../src/lib/oauthPolicy";

const g = (over: any = {}) => d({ provider: "google", emailVerified: true, email: "a@b.com", existingPasswordHash: null, ...over });
const m = (over: any = {}) => d({ provider: "azure-ad", emailVerified: false, email: "a@b.com", existingPasswordHash: null, ...over });

assert.equal(g(), "create");
assert.equal(g({ emailVerified: false }), "deny");              // unverified Google email
assert.equal(g({ email: "" }), "deny");
assert.equal(g({ existingPasswordHash: "$2a$10$x" }), "allow");   // verified email links to password account
assert.equal(m(), "create");
assert.equal(m({ existingPasswordHash: "$2a$10$abcdefghijklmnopqrstuv" }), "use-original-method"); // blocks takeover
assert.equal(m({ existingPasswordHash: "oauth:google" }), "use-original-method");
assert.equal(m({ existingPasswordHash: "oauth:azure-ad" }), "allow");
console.log("oauth policy ok");
