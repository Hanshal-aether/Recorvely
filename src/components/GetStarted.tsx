"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Props = {
  totalPayments: number;
  settings: { me: { totpEnabled: boolean; usesPassword: boolean }; members: unknown[]; razorpay: { connected: boolean } } | null;
};

/** The "get started" checklist. Each step ticks itself off from real data, so it never lies. */
export default function GetStarted({ totalPayments, settings }: Props) {
  const [corrected, setCorrected] = useState(0);
  useEffect(() => {
    fetch("/api/review").then((r) => (r.ok ? r.json() : null)).then((j) => j && setCorrected(j.correctedCount ?? 0)).catch(() => {});
  }, []);

  const steps = [
    { done: true, t: "Create your account", d: "Done. Welcome aboard." },
    {
      done: totalPayments > 0 || !!settings?.razorpay.connected,
      t: "Bring in your failed payments",
      d: "Upload a spreadsheet, or connect Razorpay so new failures arrive on their own. No customer details needed.",
      acts: (
        <>
          <a className="linkbtn" href="#import">Upload a file</a>
          <Link className="linkbtn" href="/dashboard/settings#razorpay">Connect Razorpay</Link>
          <a className="linkbtn" href="/samples/sample-failed-payments.csv" download>Try the sample file</a>
        </>
      ),
    },
    {
      done: corrected > 0,
      t: "Teach it with one correction",
      d: "See a payment we labelled wrongly? Click the right category. Your correction is saved and can train the model.",
      acts: <a className="linkbtn" href="#review">Review labels</a>,
    },
    {
      done: !!settings && (settings.me.totpEnabled || !settings.me.usesPassword),
      t: "Secure your login",
      d: "Turn on two-factor with an authenticator app. It takes a minute.",
      acts: <Link className="linkbtn" href="/dashboard/settings#security">Turn on 2FA</Link>,
    },
    {
      done: (settings?.members.length ?? 1) > 1,
      t: "Invite a teammate",
      d: "Admins can do everything, members can import and correct, viewers can only look.",
      acts: <Link className="linkbtn" href="/dashboard/settings#team">Invite someone</Link>,
    },
  ];
  const count = steps.filter((s) => s.done).length;

  return (
    <>
      <p className="section-title">{count === steps.length ? "You are all set" : "Get started"}</p>
      <div className="panel steps">
        <div className="prog">
          <span>{count} of {steps.length} done</span>
          <div className="track"><i style={{ width: `${(count / steps.length) * 100}%` }} /></div>
        </div>
        {steps.map((s) => (
          <div className="step" key={s.t}>
            <div className={`tick ${s.done ? "on" : ""}`} aria-label={s.done ? "done" : "to do"}>{s.done ? "✓" : ""}</div>
            <div>
              <b>{s.t}</b>
              <p>{s.d}</p>
              {!s.done && s.acts && <div className="acts">{s.acts}</div>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
