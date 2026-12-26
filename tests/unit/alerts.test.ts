import { afterEach, describe, expect, it, vi } from "vitest";
import { describeAlert, isEmailConfigured, sendAlert } from "../../lib/alerts";

const recipients = ["a@example.com", "b@example.com"];
const payload = { incidentId: "GS-1", location: "Pune", category: "urban", score: 90, subject: "s", body: "b", recipients };

function mockFetch(body: unknown, status = 200) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => new Response(text, { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("sendAlert", () => {
  it("reports sent only when the server confirms delivery", async () => {
    const fetchMock = mockFetch({ success: true, status: "DELIVERED", failedRecipients: [] });
    expect(await sendAlert(payload)).toEqual({ status: "sent", failedRecipients: [], reason: "" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/send-alert");
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual(payload);
  });

  it("reports failed with the server's reason", async () => {
    mockFetch({ success: false, status: "FAILED", error: "GEOSENTINEL_SMTP_PASS is not set", failedRecipients: recipients }, 500);
    expect(await sendAlert(payload)).toEqual({ status: "failed", failedRecipients: recipients, reason: "GEOSENTINEL_SMTP_PASS is not set." });
  });

  it("reports which recipients were refused", async () => {
    mockFetch({ success: false, status: "PARTIAL", error: "Refused.", failedRecipients: ["b@example.com"] }, 500);
    expect(await sendAlert(payload)).toEqual({ status: "partial", failedRecipients: ["b@example.com"], reason: "Refused." });
  });

  it("reports failed when the site has no email service (static hosting)", async () => {
    mockFetch("<html>Not found</html>", 404);
    const result = await sendAlert(payload);
    expect(result.status).toBe("failed");
    expect(result.reason).toMatch(/no email service/i);
  });

  it.each([
    ["an HTML page with status 200", "<html></html>", 200],
    ["success without a delivered status", { success: true }, 200],
    ["a delivered status on an error response", { success: true, status: "DELIVERED" }, 500],
    ["a null body", "null", 200]
  ])("never reports sent for %s", async (_name, body, status) => {
    mockFetch(body, status);
    expect((await sendAlert(payload)).status).not.toBe("sent");
  });

  it("reports unconfirmed when there is no reply or a gateway error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect((await sendAlert(payload)).status).toBe("unconfirmed");

    mockFetch("Bad gateway", 502);
    expect((await sendAlert(payload)).status).toBe("unconfirmed");
  });
});

describe("describeAlert", () => {
  it("says the email was sent only for a confirmed send", () => {
    expect(describeAlert({ status: "sent", failedRecipients: [], reason: "" }, recipients)).toBe("Alert email sent to a@example.com, b@example.com.");
    expect(describeAlert({ status: "failed", failedRecipients: recipients, reason: "R." }, recipients)).toMatch(/NOT sent\. R\. Contact the authorities directly/);
    expect(describeAlert({ status: "unconfirmed", failedRecipients: recipients, reason: "R." }, recipients)).toMatch(/Could not confirm/);
  });

  it("names only the refused recipients for a partial send", () => {
    const text = describeAlert({ status: "partial", failedRecipients: ["b@example.com"], reason: "R." }, recipients);
    expect(text).toContain("NOT sent to b@example.com");
    expect(text).not.toContain("a@example.com");
  });
});

describe("isEmailConfigured", () => {
  it("is true only when the server says so", async () => {
    mockFetch({ configured: true });
    expect(await isEmailConfigured()).toBe(true);
    mockFetch({ configured: false });
    expect(await isEmailConfigured()).toBe(false);
    mockFetch("<html></html>", 404);
    expect(await isEmailConfigured()).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await isEmailConfigured()).toBe(false);
  });
});
