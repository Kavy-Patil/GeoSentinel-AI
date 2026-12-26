"use client";
import { useEffect, useState } from "react";
import { isEmailConfigured } from "../lib/alerts";

const STYLES = {
  checking: { background: "#f8fafc", border: "#cbd5e1", text: "#475569", dot: "#94a3b8", label: "CHECKING…" },
  configured: { background: "#f0fdf4", border: "#bbf7d0", text: "#166534", dot: "#16a34a", label: "CONFIGURED" },
  offline: { background: "#fef2f2", border: "#fecaca", text: "#991b1b", dot: "#dc2626", label: "OFFLINE — alert emails cannot be sent" }
};

export default function EmailRelayStatus({ title }: { title: string }) {
  const [state, setState] = useState<keyof typeof STYLES>("checking");

  useEffect(() => {
    let active = true;
    isEmailConfigured().then((ok) => {
      if (active) setState(ok ? "configured" : "offline");
    });
    return () => {
      active = false;
    };
  }, []);

  const s = STYLES[state];
  return (
    <div
      className="email-relay-status"
      style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: s.background, border: `1px solid ${s.border}`, padding: "3px 8px", borderRadius: "4px", marginTop: "8px", fontSize: "10px", color: s.text }}
    >
      <span className="source-dot" style={{ background: s.dot, width: "8px", height: "8px", flexShrink: 0 }} />
      <span>
        <b>{title}:</b> smtp.gmail.com:587 (TLS) · mishrasakshamm14@gmail.com · Status: {s.label}
      </span>
    </div>
  );
}
