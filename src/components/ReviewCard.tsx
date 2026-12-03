"use client";

import { useEffect, useState } from "react";

type Item = { transactionId: string; declineCode: string; declineMessage: string; category: string; confidence: number; method: string };
const CATS: [string, string][] = [
  ["soft_decline", "Soft decline (retry later)"],
  ["hard_decline", "Hard decline (ask for a new card)"],
  ["auth_failure", "Authentication failure"],
  ["risk_block", "Risk block (fraud check)"],
];
const pretty = (c: string) => c.replace(/_/g, " ");

/**
 * "Correct this classification". Shows the payments the system was least sure about.
 * A person picks the right category; that label is saved and can be exported as training data.
 */
export default function ReviewCard({ canCorrect = true }: { canCorrect?: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    const r = await fetch("/api/review");
    if (!r.ok) { setItems([]); return; }
    const j = await r.json();
    setItems(j.items); setCount(j.correctedCount);
  }
  useEffect(() => { load(); }, []);

  async function save(id: string, category: string) {
    setBusy(id); setMsg(null);
    const r = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: id, category }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { setMsg(j.error ?? "Could not save."); return; }
    setItems((cur) => (cur ?? []).filter((i) => i.transactionId !== id));
    setCount((c) => c + 1);
  }

  return (
    <>
      <p className="section-title">Help the model learn <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>· {count} corrections saved</span></p>
      <div className="panel" style={{ padding: 16, marginBottom: 28 }}>
        {items === null && <p style={{ margin: 0, color: "var(--text-dim)" }}>Loading...</p>}
        {items?.length === 0 && <p style={{ margin: 0, color: "var(--text-dim)" }}>Nothing to review yet. Import some payments or connect Razorpay, and the least certain ones will show up here.</p>}
        {msg && <p style={{ margin: "0 0 10px", color: "var(--danger)", fontWeight: 600 }}>{msg}</p>}
        {items?.slice(0, 5).map((i) => (
          <div key={i.transactionId} style={{ borderBottom: "1px solid var(--border)", padding: "12px 0" }}>
            <div style={{ fontFamily: "var(--mono)", fontSize: 13 }}>{i.declineCode} <span style={{ color: "var(--text-dim)" }}>· {i.declineMessage}</span></div>
            <div style={{ fontSize: 13, margin: "4px 0 8px", color: "var(--text-dim)" }}>
              We said <b style={{ color: "var(--text)" }}>{pretty(i.category)}</b> ({Math.round(i.confidence * 100)}% sure, by {i.method}). What is it really?
            </div>
            {!canCorrect && <div style={{ fontSize: 13, color: "var(--text-dim)" }}>View only. Ask an admin to make you a member to correct labels.</div>}
            {canCorrect && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {CATS.map(([v, label]) => (
                <button key={v} className={v === i.category ? "btn-primary" : "btn-secondary"} disabled={busy === i.transactionId} onClick={() => save(i.transactionId, v)} style={{ fontSize: 13, padding: "6px 10px" }}>
                  {v === i.category ? "Yes, " : ""}{label}
                </button>
              ))}
            </div>}
          </div>
        ))}
        {items && items.length > 5 && <p style={{ margin: "10px 0 0", color: "var(--text-dim)", fontSize: 13 }}>{items.length - 5} more waiting.</p>}
      </div>
    </>
  );
}
