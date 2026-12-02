"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";

type Settings = {
  workspace: { id: string; name: string };
  me: { id: string; email: string; role: string; totpEnabled: boolean; usesPassword: boolean };
  members: { id: string; email: string; role: string; totpEnabled: boolean }[];
  invites: { id: string; email: string; role: string; expiresAt: string }[];
  razorpay: { connected: boolean; url: string | null };
};

const input: React.CSSProperties = { border: "2px solid var(--ink)", borderRadius: 12, padding: "9px 12px", fontSize: 15, background: "#fff", color: "var(--text)", minWidth: 0 };
const row: React.CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };
const note: React.CSSProperties = { color: "var(--text-dim)", fontSize: 13, margin: "6px 0 0" };
const roleHelp = "Admin: everything. Member: import, correct labels, view. Viewer: view only.";

async function call(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, j };
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn-secondary" style={{ padding: "6px 10px", fontSize: 13 }} onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export default function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    const { ok, j } = await call("/api/settings", "GET");
    if (!ok) { setErr("Please log in again."); return; }
    setS(j);
  };
  useEffect(() => { load(); }, []);

  if (err) return <div className="container"><p>{err} <Link href="/login">Log in</Link></p></div>;
  if (!s) return <div className="container"><p style={{ color: "var(--text-dim)" }}>Loading...</p></div>;
  const isAdmin = s.me.role === "admin";

  return (
    <div className="app">
    <div className="container">
      <header className="dash-hero">
        <div>
          <span className="pill">SETTINGS</span>
          <h1>{s.workspace.name}</h1>
          <p>Signed in as {s.me.email} · {s.me.role}. Manage your team, security and connections here.</p>
        </div>
        <div className="nav">
          <Link href="/dashboard" className="btn-secondary">Back to dashboard</Link>
        </div>
      </header>

      <WorkspaceCard s={s} isAdmin={isAdmin} reload={load} />
      <TeamCard s={s} isAdmin={isAdmin} reload={load} />
      <SecurityCard s={s} reload={load} />
      <RazorpayCard s={s} isAdmin={isAdmin} reload={load} />
      <DangerCard s={s} isAdmin={isAdmin} />
    </div>
    </div>
  );
}

function WorkspaceCard({ s, isAdmin, reload }: { s: Settings; isAdmin: boolean; reload: () => void }) {
  const [name, setName] = useState(s.workspace.name);
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    const { ok, j } = await call("/api/settings", "PATCH", { name });
    setMsg(ok ? "Saved." : j.error ?? "Could not save."); if (ok) reload();
  }
  return (
    <>
      <p className="section-title">Workspace</p>
      <div className="panel" style={{ padding: 16, marginBottom: 28 }}>
        <div style={row}>
          <input style={{ ...input, flex: 1, minWidth: 200 }} value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} maxLength={60} aria-label="Workspace name" />
          {isAdmin && <button className="btn-primary" onClick={save} disabled={name.trim() === s.workspace.name}>Rename</button>}
        </div>
        <p style={note}>{isAdmin ? "This is the name your team sees." : "Only an admin can rename the workspace."} {msg}</p>
      </div>
    </>
  );
}

function TeamCard({ s, isAdmin, reload }: { s: Settings; isAdmin: boolean; reload: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function invite() {
    setMsg(null); setLink(null);
    const { ok, j } = await call("/api/team/invite", "POST", { email, role });
    if (!ok) { setMsg(j.error ?? "Could not invite."); return; }
    setLink(j.link); setEmail(""); reload();
  }
  async function setMemberRole(id: string, r: string) {
    const { ok, j } = await call(`/api/team/members/${id}`, "PATCH", { role: r });
    if (!ok) setMsg(j.error); reload();
  }
  async function remove(id: string, mail: string) {
    if (!confirm(`Remove ${mail} from this workspace? Their account will be deleted.`)) return;
    const { ok, j } = await call(`/api/team/members/${id}`, "DELETE");
    if (!ok) setMsg(j.error); reload();
  }
  async function revoke(id: string) { await call(`/api/team/invite/${id}`, "DELETE"); reload(); }

  return (
    <>
      <p className="section-title" id="team">Team</p>
      <div className="panel" style={{ padding: 16, marginBottom: 28 }}>
        {s.members.map((m) => (
          <div key={m.id} style={{ ...row, justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <div>
              <b>{m.email}</b>{m.id === s.me.id && <span style={{ color: "var(--text-dim)" }}> (you)</span>}
              <div style={{ fontSize: 12, color: "var(--text-dim)" }}>{m.totpEnabled ? "2FA on" : "2FA off"}</div>
            </div>
            {isAdmin && m.id !== s.me.id ? (
              <div style={row}>
                <select style={input} value={m.role} onChange={(e) => setMemberRole(m.id, e.target.value)} aria-label={`Role for ${m.email}`}>
                  <option value="admin">admin</option><option value="member">member</option><option value="viewer">viewer</option>
                </select>
                <button className="btn-secondary" onClick={() => remove(m.id, m.email)}>Remove</button>
              </div>
            ) : <span style={{ color: "var(--text-dim)" }}>{m.role}</span>}
          </div>
        ))}
        {isAdmin && s.invites.map((i) => (
          <div key={i.id} style={{ ...row, justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)", color: "var(--text-dim)" }}>
            <span>{i.email} · invited as {i.role} · expires {new Date(i.expiresAt).toLocaleDateString()}</span>
            <button className="btn-secondary" onClick={() => revoke(i.id)}>Cancel invite</button>
          </div>
        ))}
        {isAdmin && (
          <div style={{ marginTop: 14 }}>
            <div style={row}>
              <input style={{ ...input, flex: 1, minWidth: 200 }} type="email" placeholder="teammate@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Invite email" />
              <select style={input} value={role} onChange={(e) => setRole(e.target.value)} aria-label="Invite role">
                <option value="admin">admin</option><option value="member">member</option><option value="viewer">viewer</option>
              </select>
              <button className="btn-primary" onClick={invite} disabled={!email.includes("@")}>Create invite</button>
            </div>
            <p style={note}>{roleHelp}</p>
            {link && (
              <div style={{ marginTop: 10, background: "var(--accent-soft)", borderRadius: 10, padding: 12 }}>
                <b>Send this link to your teammate</b> (it works for 7 days and only for that email):
                <div style={{ ...row, marginTop: 6 }}><code style={{ wordBreak: "break-all", fontSize: 12, flex: 1 }}>{link}</code><Copy text={link} /></div>
                <p style={note}>We do not send email yet, so paste the link into your own message.</p>
              </div>
            )}
          </div>
        )}
        {msg && <p style={{ ...note, color: "var(--danger)", fontWeight: 600 }}>{msg}</p>}
      </div>
    </>
  );
}

function SecurityCard({ s, reload }: { s: Settings; reload: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [pw, setPw] = useState("");
  const [off, setOff] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function start() { setMsg(null); const { ok, j } = await call("/api/2fa/setup", "POST"); ok ? setSetup(j) : setMsg(j.error); }
  async function enable() {
    const { ok, j } = await call("/api/2fa/enable", "POST", { code });
    if (!ok) { setMsg(j.error); return; }
    setSetup(null); setCode(""); setCodes(j.recoveryCodes); reload();
  }
  async function disable() {
    const { ok, j } = await call("/api/2fa/disable", "POST", { password: pw, code });
    if (!ok) { setMsg(j.error); return; }
    setOff(false); setPw(""); setCode(""); setMsg("Two-factor is off."); reload();
  }

  return (
    <>
      <p className="section-title" id="security">Security · two-factor authentication</p>
      <div className="panel" style={{ padding: 16, marginBottom: 28 }}>
        {!s.me.usesPassword && <p style={{ margin: 0 }}>You sign in with Google or Microsoft, so turn on two-step verification in that account. It then protects Recoverly too.</p>}
        {s.me.usesPassword && !s.me.totpEnabled && !setup && !codes && (
          <>
            <p style={{ margin: "0 0 10px" }}>Ask for a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password) every time you log in.</p>
            <button className="btn-primary" onClick={start}>Turn on two-factor</button>
          </>
        )}
        {setup && (
          <div>
            <p style={{ margin: "0 0 8px" }}><b>1.</b> Scan this with your authenticator app, or type the key.</p>
            <div style={{ ...row, alignItems: "flex-start", gap: 16 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} style={{ border: "1px solid var(--border)", borderRadius: 10 }} />
              <div><code style={{ wordBreak: "break-all" }}>{setup.secret}</code><p style={note}>Keep this key private.</p></div>
            </div>
            <p style={{ margin: "12px 0 8px" }}><b>2.</b> Type the 6-digit code it shows.</p>
            <div style={row}>
              <input style={input} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} />
              <button className="btn-primary" onClick={enable} disabled={code.replace(/\s/g, "").length !== 6}>Confirm</button>
            </div>
          </div>
        )}
        {codes && (
          <div style={{ background: "var(--accent-soft)", borderRadius: 10, padding: 12 }}>
            <b>Two-factor is on. Save these recovery codes now.</b>
            <p style={note}>Each works once if you lose your phone. They will not be shown again.</p>
            <pre style={{ margin: "8px 0", fontFamily: "var(--mono)", fontSize: 14, columns: 2 }}>{codes.join("\n")}</pre>
            <div style={row}><Copy text={codes.join("\n")} /><button className="btn-secondary" onClick={() => setCodes(null)}>I saved them</button></div>
          </div>
        )}
        {s.me.usesPassword && s.me.totpEnabled && !codes && (
          <>
            <p style={{ margin: "0 0 10px" }}>Two-factor is <b>on</b>.</p>
            {!off ? <button className="btn-secondary" onClick={() => setOff(true)}>Turn off</button> : (
              <div style={row}>
                <input style={input} type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
                <input style={input} placeholder="Authenticator or recovery code" value={code} onChange={(e) => setCode(e.target.value)} />
                <button className="btn-primary" onClick={disable}>Confirm turn off</button>
              </div>
            )}
          </>
        )}
        {msg && <p style={{ ...note, fontWeight: 600 }}>{msg}</p>}
      </div>
    </>
  );
}

function RazorpayCard({ s, isAdmin, reload }: { s: Settings; isAdmin: boolean; reload: () => void }) {
  const [made, setMade] = useState<{ url: string; secret: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function connect() {
    if (s.razorpay.connected && !confirm("This makes a NEW URL and secret. The old ones stop working until you update Razorpay. Continue?")) return;
    const { ok, j } = await call("/api/integrations/razorpay", "POST");
    ok ? (setMade(j), reload()) : setMsg(j.error);
  }
  async function disconnect() {
    if (!confirm("Disconnect Razorpay? New failed payments will stop arriving.")) return;
    await call("/api/integrations/razorpay", "DELETE"); setMade(null); reload();
  }
  return (
    <>
      <p className="section-title" id="razorpay">Connect Razorpay (no code)</p>
      <div className="panel" style={{ padding: 16, marginBottom: 28 }}>
        <p style={{ margin: "0 0 10px" }}>Status: <b>{s.razorpay.connected ? "connected" : "not connected"}</b>. We never touch money. Razorpay only tells us when a payment fails.</p>
        {isAdmin ? (
          <div style={row}>
            <button className="btn-primary" onClick={connect}>{s.razorpay.connected ? "Make a new URL and secret" : "Connect Razorpay"}</button>
            {s.razorpay.connected && <button className="btn-secondary" onClick={disconnect}>Disconnect</button>}
          </div>
        ) : <p style={note}>Only an admin can change this.</p>}
        {made && (
          <div style={{ marginTop: 12, background: "var(--accent-soft)", borderRadius: 10, padding: 12 }}>
            <ol style={{ margin: "0 0 10px", paddingLeft: 18 }}>
              <li>In Razorpay Dashboard open <b>Account &amp; Settings → Webhooks → Add New Webhook</b>.</li>
              <li>Paste the URL below. Paste the secret into <b>Secret</b>.</li>
              <li>Tick <b>payment.failed</b> and save.</li>
            </ol>
            <div style={row}><b>URL</b><code style={{ wordBreak: "break-all", fontSize: 12, flex: 1 }}>{made.url}</code><Copy text={made.url} /></div>
            <div style={{ ...row, marginTop: 6 }}><b>Secret</b><code style={{ wordBreak: "break-all", fontSize: 12, flex: 1 }}>{made.secret}</code><Copy text={made.secret} /></div>
            <p style={note}>The secret is shown once. We keep only an encrypted copy.</p>
          </div>
        )}
        {!made && s.razorpay.connected && s.razorpay.url && <p style={note}>Your webhook URL: <code style={{ wordBreak: "break-all" }}>{s.razorpay.url}</code></p>}
        {msg && <p style={{ ...note, color: "var(--danger)" }}>{msg}</p>}
      </div>
    </>
  );
}

function DangerCard({ s, isAdmin }: { s: Settings; isAdmin: boolean }) {
  const [scope, setScope] = useState<"me" | "workspace" | null>(null);
  const [pw, setPw] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  async function go() {
    const { ok, j } = await call("/api/account", "DELETE", { scope, password: pw, confirm: confirmText });
    if (!ok) { setMsg(j.error); return; }
    signOut({ callbackUrl: "/" });
  }
  return (
    <>
      <p className="section-title" style={{ color: "var(--danger)" }}>Danger zone</p>
      <div className="panel" style={{ padding: 16, borderColor: "var(--danger)" }}>
        <div style={row}>
          <button className="btn-secondary" onClick={() => setScope("me")}>Delete my account</button>
          {isAdmin && <button className="btn-secondary" style={{ color: "var(--danger)" }} onClick={() => setScope("workspace")}>Delete workspace</button>}
        </div>
        {scope && (
          <div style={{ marginTop: 12 }}>
            <p style={{ margin: "0 0 8px" }}>
              {scope === "me"
                ? "This removes your login. The workspace and its data stay for your team."
                : `This permanently deletes "${s.workspace.name}": every member, every payment, the audit trail and API keys. It cannot be undone.`}
            </p>
            <div style={row}>
              {s.me.usesPassword && <input style={input} type="password" placeholder="Your password" value={pw} onChange={(e) => setPw(e.target.value)} />}
              <input style={input} placeholder="Type DELETE" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
              <button className="btn-primary" style={{ background: "var(--danger)" }} onClick={go} disabled={confirmText !== "DELETE"}>Delete forever</button>
              <button className="btn-secondary" onClick={() => { setScope(null); setMsg(null); }}>Cancel</button>
            </div>
            {msg && <p style={{ ...note, color: "var(--danger)", fontWeight: 600 }}>{msg}</p>}
          </div>
        )}
      </div>
    </>
  );
}
