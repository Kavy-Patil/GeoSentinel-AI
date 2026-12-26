export type AlertPayload = {
  incidentId: string;
  location: string;
  category: string;
  score: number;
  subject: string;
  body: string;
  recipients: string[];
  /** Marks the email as a demo, not a real incident. */
  simulated?: boolean;
};

/**
 * What is actually known about an alert email:
 * - sent: the mail server accepted it for every recipient
 * - partial: the mail server refused some recipients
 * - failed: it was not sent
 * - unconfirmed: no usable reply, so it may or may not have been sent
 */
export type AlertStatus = "sent" | "partial" | "failed" | "unconfirmed";

export type AlertResult = {
  status: AlertStatus;
  failedRecipients: string[];
  reason: string;
};

const SEND_TIMEOUT_MS = 30000;
const STATUS_TIMEOUT_MS = 8000;

/** Sends an alert. Only reports "sent" when the server explicitly confirms it. */
export async function sendAlert(payload: AlertPayload): Promise<AlertResult> {
  const all = payload.recipients;

  let res: Response;
  try {
    res = await fetch("/api/send-alert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
    });
  } catch {
    return { status: "unconfirmed", failedRecipients: all, reason: "The email service could not be reached or did not reply in time." };
  }

  let data: { success?: boolean; status?: string; error?: string | null; failedRecipients?: string[] } | null = null;
  try {
    data = await res.json();
  } catch {
    // Not JSON: this is not a reply from the alert server.
  }

  if (!data || typeof data !== "object") {
    if (res.status === 404 || res.status === 405) {
      return { status: "failed", failedRecipients: all, reason: "This site has no email service running." };
    }
    return {
      status: res.status >= 500 ? "unconfirmed" : "failed",
      failedRecipients: all,
      reason: `The email service gave an unexpected reply (HTTP ${res.status}).`
    };
  }

  if (res.ok && data.success === true && data.status === "DELIVERED") {
    return { status: "sent", failedRecipients: [], reason: "" };
  }

  const error = data.error?.trim() || `The email service reported a failure (HTTP ${res.status})`;
  const reason = /[.!?]$/.test(error) ? error : `${error}.`;
  const refused = data.failedRecipients;
  if (data.status === "PARTIAL" && Array.isArray(refused) && refused.length > 0) {
    return { status: "partial", failedRecipients: refused, reason };
  }
  return { status: "failed", failedRecipients: all, reason };
}

/** One-line summary of an alert result for on-screen messages. */
export function describeAlert(result: AlertResult, recipients: string[]): string {
  const list = (emails: string[]) => emails.join(", ");
  switch (result.status) {
    case "sent":
      return `Alert email sent to ${list(recipients)}.`;
    case "partial":
      return `Alert email was NOT sent to ${list(result.failedRecipients)}. ${result.reason} Contact them directly.`;
    case "unconfirmed":
      return `Could not confirm that the alert email was sent. ${result.reason} Contact the authorities directly.`;
    default:
      return `Alert email was NOT sent. ${result.reason} Contact the authorities directly.`;
  }
}

/** True only when the server says it is set up to send email. */
export async function isEmailConfigured(): Promise<boolean> {
  try {
    const res = await fetch("/api/smtp/status", { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    if (!res.ok) return false;
    return (await res.json())?.configured === true;
  } catch {
    return false;
  }
}
