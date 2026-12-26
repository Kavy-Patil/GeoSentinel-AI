"use client";
import { useState, useRef, ChangeEvent, DragEvent } from "react";
import type { AnalysisCategory, Recipient } from "../lib/geoguard/types";
import { AlertResult, describeAlert, sendAlert } from "../lib/alerts";
import EmailRelayStatus from "./EmailRelayStatus";

type Props = {
  currentCity?: string;
  currentCategory: AnalysisCategory;
  recipients: Recipient[];
  /** Called once the outcome of the alert email is known, whether or not it was sent. */
  onAlertResult?: (message: string, sent: boolean) => void;
};

type VerificationState = "idle" | "analyzing" | "matched" | "discarded";

export default function EvidenceUploadVerification({
  currentCity = "",
  currentCategory,
  recipients,
  onAlertResult
}: Props) {
  const [category, setCategory] = useState<AnalysisCategory>(currentCategory || "urban");
  const [locationName, setLocationName] = useState(currentCity || "");
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null);
  const [evidenceFileName, setEvidenceFileName] = useState("");
  const [evidenceFileSize, setEvidenceFileSize] = useState("");
  const [verificationState, setVerificationState] = useState<VerificationState>("idle");
  const [progressStep, setProgressStep] = useState(0);
  const [matchScore, setMatchScore] = useState<number>(0);
  const [incidentId, setIncidentId] = useState("");
  const [auditLog, setAuditLog] = useState<string[]>([]);
  // null while the alert email is still being sent
  const [alertResult, setAlertResult] = useState<AlertResult | null>(null);
  const run = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync with parent city if user changes it
  if (!locationName && currentCity) {
    setLocationName(currentCity);
  }

  function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      alert("Please upload an image file (.jpg, .png, .webp).");
      return;
    }
    setEvidenceFileName(file.name);
    setEvidenceFileSize(`${(file.size / 1024).toFixed(1)} KB`);
    setVerificationState("idle");
    setMatchScore(0);
    setAuditLog([]);

    const reader = new FileReader();
    reader.onload = (e) => {
      setEvidencePreview(e.target?.result as string);
    };
    reader.readAsDataURL(file);
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  }

  function loadSample(match: boolean) {
    setVerificationState("idle");
    setAuditLog([]);
    if (match) {
      if (category === "landslide") {
        setEvidenceFileName("field_wayanad_scarp_inspection.jpg");
        setEvidencePreview("/imagery/wayanad_after.jpg");
        setLocationName("Wayanad");
      } else if (category === "flood") {
        setEvidenceFileName("brahmaputra_flood_site_evidence.jpg");
        setEvidencePreview("/imagery/assam_after.jpg");
        setLocationName("Assam");
      } else {
        setEvidenceFileName("ground_illegal_construction_photo.jpg");
        setEvidencePreview("/imagery/pune_after.jpg");
        setLocationName("Pune");
      }
      setEvidenceFileSize("318.4 KB");
    } else {
      setEvidenceFileName("unrelated_offsite_photo_test.jpg");
      setEvidencePreview("/imagery/amravati_before.jpg");
      setLocationName("Mismatched Unknown Zone");
      setEvidenceFileSize("142.1 KB");
    }
  }

  async function runVerification() {
    if (!evidencePreview) {
      alert("Please upload an evidence image first.");
      return;
    }

    const currentRun = ++run.current;
    setVerificationState("analyzing");
    setAlertResult(null);
    setProgressStep(1);

    // DEMO: the steps below are timed delays. The photo is never analysed.
    await new Promise((r) => setTimeout(r, 700));
    setProgressStep(2);

    await new Promise((r) => setTimeout(r, 800));
    setProgressStep(3);

    await new Promise((r) => setTimeout(r, 700));

    // DEMO: the outcome depends only on the location and file name, and the score is random.
    const locLower = (locationName || currentCity || "").toLowerCase();
    const fnameLower = evidenceFileName.toLowerCase();

    let isMatch = false;
    let computedScore = 0;

    const knownKeys = ["amravati", "pune", "jaipur", "delhi", "mumbai", "hyderabad", "bengaluru", "assam", "dharali", "wayanad", "manali"];
    const hasKnownLocation = knownKeys.some((k) => locLower.includes(k));
    const isMismatchedSample = fnameLower.includes("unrelated") || locLower.includes("unknown") || locLower.includes("mismatched");

    if (isMismatchedSample) {
      isMatch = false;
      computedScore = +(20 + Math.random() * 18).toFixed(1); // 20 - 38%
    } else if (hasKnownLocation || evidencePreview.startsWith("/imagery/")) {
      isMatch = true;
      computedScore = +(84 + Math.random() * 11).toFixed(1); // 84 - 95%
    } else {
      computedScore = +(30 + Math.random() * 32).toFixed(1); // < 75%
      isMatch = computedScore >= 75;
    }

    setMatchScore(computedScore);

    if (isMatch) {
      const id = `GS-AUTH-${category.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`;
      setIncidentId(id);
      setVerificationState("matched");

      const logs = [
        `[DEMO] The photo was not analysed or compared with satellite imagery.`,
        `[DEMO] "${locationName || "This location"}" counts as a match in this demo.`,
        `[DEMO] Score ${computedScore}% is a random number, not a measurement.`
      ];
      setAuditLog(logs);

      // Send the alert email and report what actually happened to it
      const emails = recipients.map((r) => r.email);
      const catTitle = category === "urban" ? "ILLEGAL URBAN ENCROACHMENT" : category === "flood" ? "FLOOD INUNDATION" : "LANDSLIDE COLLAPSE";
      const subject = `[GeoSentinel AI] DEMO, NOT A REAL INCIDENT: ${catTitle} at ${locationName} (#${id})`;
      const body = (
        `DEMO MESSAGE: THIS IS NOT A REAL INCIDENT. NO ACTION IS NEEDED.\n` +
        `It was sent by a simulated evidence check on the GeoSentinel AI website.\n\n` +
        `Demo ID: #${id}\n` +
        `Category: ${catTitle}\n` +
        `Location: ${locationName}\n` +
        `Simulated Score: ${computedScore}% (random number)\n` +
        `Evidence File: ${evidenceFileName} (${evidenceFileSize})\n` +
        `Timestamp: ${new Date().toISOString()}\n\n` +
        `The submitted photo was not analysed or compared with satellite data, and nothing about this report has been verified.\n\n` +
        `Sent to:\n` +
        recipients.map((r) => `- ${r.email}`).join("\n")
      );

      const result = await sendAlert({
        incidentId: id,
        location: locationName,
        category,
        score: computedScore,
        subject,
        body,
        recipients: emails,
        simulated: true
      });
      const summary = describeAlert(result, emails);

      // Skip the panel if the form was cleared or a new check started meanwhile
      if (run.current === currentRun) {
        setAlertResult(result);
        setAuditLog([...logs, `[ALERT EMAIL: ${result.status.toUpperCase()}] ${summary}`]);
      }

      onAlertResult?.(`Demo evidence check #${id} at ${locationName} (simulated match): ${summary}`, result.status === "sent");
    } else {
      setVerificationState("discarded");
      const logs = [
        `[DEMO] The photo was not analysed or compared with satellite imagery.`,
        `[DEMO] "${locationName || "This location"}" does not count as a match in this demo.`,
        `[DEMO] Score ${computedScore}% is a random number, not a measurement.`,
        `[NO ALERT SENT] The demo only emails an alert after a simulated match.`
      ];
      setAuditLog(logs);
    }
  }

  function resetForm() {
    run.current++;
    setEvidencePreview(null);
    setEvidenceFileName("");
    setEvidenceFileSize("");
    setVerificationState("idle");
    setMatchScore(0);
    setAuditLog([]);
  }

  const sending = verificationState === "matched" && !alertResult;
  const alertColors = !alertResult
    ? { border: "#cbd5e1", heading: "#334155", text: "#475569" }
    : alertResult.status === "sent"
    ? { border: "#a7f3d0", heading: "#065f46", text: "#047857" }
    : { border: "#f87171", heading: "#991b1b", text: "#b91c1c" };
  const alertHeading = !alertResult
    ? "Sending alert email to authorities…"
    : {
        sent: "✓ Alert email sent to authorities:",
        partial: "⚠️ Alert email NOT sent to some authorities:",
        failed: "⚠️ Alert email NOT sent:",
        unconfirmed: "⚠️ Alert email could not be confirmed:"
      }[alertResult.status];

  function recipientStatus(email: string) {
    if (!alertResult) return "Sending…";
    if (!alertResult.failedRecipients.includes(email)) return "Sent";
    return alertResult.status === "unconfirmed" ? "Not confirmed" : "Not sent";
  }

  return (
    <div className="evidence-portal-card">
      <div className="evidence-portal-header">
        <div>
          <div className="eyebrow" style={{ color: "#0f766e" }}>INTELLIGENT EVIDENCE CROSS-VERIFICATION · DEMO</div>
          <h3>Upload Ground Evidence & Satellite AI Verification (Simulated)</h3>
          <p style={{ fontSize: "12px", color: "#64757b", margin: 0, lineHeight: 1.6 }}>
            Upload citizen, field, or drone photos of illegal urban encroachment, flood inundation, or landslides.
            A simulated match sends a demo email to the registered addresses; a simulated mismatch is discarded.
          </p>
          <div
            className="demo-notice"
            role="note"
            style={{ background: "#fffbeb", border: "1px solid #f59e0b", color: "#92400e", borderRadius: "6px", padding: "10px 12px", marginTop: "10px", fontSize: "12px", lineHeight: 1.6 }}
          >
            <b>⚠️ Demo only: this check is simulated.</b> Your photo is not analysed or compared with satellite data.
            The result depends only on the location and file name, and the score is a random number.
            In a real emergency, contact the authorities directly.
          </div>
          <EmailRelayStatus title="SMTP Dispatch Relay" />
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="quick-sample-btn"
            style={{ background: "#ecfdf5", border: "1px solid #10b981", color: "#047857", padding: "6px 10px", fontSize: "11px", fontWeight: 700, borderRadius: "5px" }}
            onClick={() => loadSample(true)}
          >
            ✓ Test Matching Evidence (Sends Demo Email)
          </button>
          <button
            type="button"
            className="quick-sample-btn"
            style={{ background: "#fef2f2", border: "1px solid #ef4444", color: "#b91c1c", padding: "6px 10px", fontSize: "11px", fontWeight: 700, borderRadius: "5px" }}
            onClick={() => loadSample(false)}
          >
            ✕ Test Non-Matching (Auto-Discard)
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" }}>
        <div>
          <label style={{ margin: "0 0 6px" }}>Incident Domain</label>
          <select value={category} onChange={(e) => setCategory(e.target.value as AnalysisCategory)}>
            <option value="urban">Illegal Urban Encroachment</option>
            <option value="flood">Flood Inundation & Overflow</option>
            <option value="landslide">Landslide & Slope Collapse</option>
          </select>
        </div>
        <div>
          <label style={{ margin: "0 0 6px" }}>Reported Location / AOI</label>
          <input
            placeholder="Enter location name or area of interest"
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
          />
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={onFileChange}
      />

      {!evidencePreview ? (
        <div
          className="evidence-dropzone"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
        >
          <div style={{ fontSize: "28px", marginBottom: "8px" }}>📷</div>
          <b style={{ fontSize: "13px", color: "#1e293b" }}>Click to select or drag & drop evidence image</b>
          <p style={{ fontSize: "11px", color: "#64748b", margin: "6px 0 0" }}>
            Supports high-resolution JPG, PNG, WEBP site photos, drone captures, or mobile evidence photos.
          </p>
        </div>
      ) : (
        <div className="evidence-preview-row">
          <img src={evidencePreview} alt="Uploaded ground evidence" className="evidence-preview-img" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: "13px", color: "#0f172a" }}>{evidenceFileName}</b>
              <button
                type="button"
                style={{ background: "transparent", border: 0, color: "#ef4444", fontSize: "11px", fontWeight: 700 }}
                onClick={resetForm}
              >
                ✕ Remove
              </button>
            </div>
            <p style={{ fontSize: "11px", color: "#64748b", margin: "4px 0 10px" }}>
              File Size: {evidenceFileSize} · Ready for the simulated check
            </p>

            <button
              type="button"
              className="verify-action-btn"
              disabled={verificationState === "analyzing" || sending}
              onClick={runVerification}
            >
              {verificationState === "analyzing" ? "Running Simulated Check…" : "🔍 Run Simulated Satellite Check"}
            </button>
          </div>
        </div>
      )}

      {/* Verification Analysis Progress */}
      {verificationState === "analyzing" && (
        <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "6px", padding: "16px", marginTop: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
            <span className="source-dot" style={{ background: "#0f766e", width: "10px", height: "10px" }} />
            <b style={{ fontSize: "12px", color: "#0f172a" }}>Simulated Satellite Check in Progress…</b>
          </div>
          <div style={{ fontSize: "11px", color: "#475569", lineHeight: 1.8 }}>
            <div style={{ fontWeight: progressStep >= 1 ? 700 : 400, color: progressStep >= 1 ? "#0f766e" : "#94a3b8" }}>
              ✓ Step 1 (simulated): Read the features in the photo
            </div>
            <div style={{ fontWeight: progressStep >= 2 ? 700 : 400, color: progressStep >= 2 ? "#0f766e" : "#94a3b8" }}>
              {progressStep >= 2 ? "✓" : "○"} Step 2 (simulated): Find satellite imagery for {locationName || "the location"}
            </div>
            <div style={{ fontWeight: progressStep >= 3 ? 700 : 400, color: progressStep >= 3 ? "#0f766e" : "#94a3b8" }}>
              {progressStep >= 3 ? "✓" : "○"} Step 3 (simulated): Compare the photo with the imagery
            </div>
          </div>
        </div>
      )}

      {/* SIMULATED MATCH */}
      {verificationState === "matched" && (
        <div className="verification-result-box match">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <span style={{ background: "#b45309", color: "white", padding: "4px 9px", borderRadius: "4px", fontSize: "10px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Demo · Simulated match
              </span>
              <h4 style={{ fontSize: "17px", margin: "8px 0 4px", color: "#065f46" }}>
                Simulated Match: This Evidence Has Not Been Verified
              </h4>
              <p style={{ fontSize: "12px", color: "#047857", margin: 0 }}>
                Demo ID: <b>#{incidentId}</b> · Location: <b>{locationName}</b>
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "10px", textTransform: "uppercase", color: "#047857", fontWeight: 700 }}>Simulated Score (random)</div>
              <div className="match-score-badge" style={{ color: "#047857" }}>{matchScore}%</div>
            </div>
          </div>

          <div
            className="alert-email-result"
            role={alertResult && alertResult.status !== "sent" ? "alert" : "status"}
            style={{ background: "#ffffff", border: `1px solid ${alertColors.border}`, borderRadius: "6px", padding: "14px", margin: "14px 0" }}
          >
            <b style={{ fontSize: "12px", color: alertColors.heading }}>{alertHeading}</b>
            <ul style={{ margin: "8px 0 0", paddingLeft: "18px", fontSize: "11px", color: alertColors.text, lineHeight: 1.8 }}>
              {recipients.map((r) => (
                <li key={r.id}>
                  <b>{r.email}</b> — {recipientStatus(r.email)}
                </li>
              ))}
            </ul>
            {alertResult && alertResult.status !== "sent" && (
              <p style={{ fontSize: "12px", color: alertColors.heading, margin: "8px 0 0", lineHeight: 1.6 }}>
                {describeAlert(alertResult, recipients.map((r) => r.email))}
              </p>
            )}
          </div>

          <div style={{ fontSize: "11px", color: "#047857", background: "#f0fdf4", padding: "10px", borderRadius: "4px" }}>
            <b>Demo Log:</b>
            {auditLog.map((log, i) => (
              <div key={i} style={{ marginTop: "2px" }}>{log}</div>
            ))}
          </div>
        </div>
      )}

      {/* SIMULATED MISMATCH */}
      {verificationState === "discarded" && (
        <div className="verification-result-box discarded">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <span style={{ background: "#b45309", color: "white", padding: "4px 9px", borderRadius: "4px", fontSize: "10px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Demo · Simulated mismatch
              </span>
              <h4 style={{ fontSize: "17px", margin: "8px 0 4px", color: "#991b1b" }}>
                Simulated Mismatch: This Evidence Has Not Been Checked
              </h4>
              <p style={{ fontSize: "12px", color: "#b91c1c", margin: 0 }}>
                Location: <b>{locationName || "Reported AOI"}</b>
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "10px", textTransform: "uppercase", color: "#b91c1c", fontWeight: 700 }}>Simulated Score (random)</div>
              <div className="match-score-badge" style={{ color: "#dc2626" }}>{matchScore}%</div>
              <small style={{ fontSize: "9px", color: "#991b1b" }}>Minimum 75.0% required</small>
            </div>
          </div>

          <div style={{ background: "#ffffff", border: "1px solid #fecaca", borderRadius: "6px", padding: "14px", margin: "14px 0" }}>
            <b style={{ fontSize: "12px", color: "#991b1b" }}>
              No Alert Sent
            </b>
            <p style={{ fontSize: "11px", color: "#7f1d1d", margin: "4px 0 0", lineHeight: 1.6 }}>
              This demo did not analyse the photo, so this result says nothing about whether the report is true.{" "}
              <b>No alert emails were sent to authorities.</b> If this is a real incident, contact them directly.
            </p>
          </div>

          <div style={{ fontSize: "11px", color: "#7f1d1d", background: "#fff5f5", padding: "10px", borderRadius: "4px" }}>
            <b>Demo Log:</b>
            {auditLog.map((log, i) => (
              <div key={i} style={{ marginTop: "2px" }}>{log}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
