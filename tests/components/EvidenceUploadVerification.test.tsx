import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import EvidenceUploadVerification from "../../components/EvidenceUploadVerification";
import type { Recipient } from "../../lib/geoguard/types";

const mockRecipients: Recipient[] = [
  { id: "1", email: "mishrasakshamm14@gmail.com", verified: true, consent: true, createdAt: "2026-10-10" },
  { id: "2", email: "shettysoumya20032@gmail.com", verified: true, consent: true, createdAt: "2026-10-10" },
  { id: "3", email: "jeeapriltest@gmail.com", verified: true, consent: true, createdAt: "2026-10-10" }
];

/** Answers the email status check and the send request like the real server would. */
function mockEmailServer({ configured = true, status = 200, body }: { configured?: boolean; status?: number; body?: unknown } = {}) {
  const reply = body ?? { success: true, status: "DELIVERED", failedRecipients: [] };
  const fn = vi.fn(async (url: string) =>
    url === "/api/smtp/status"
      ? new Response(JSON.stringify({ configured }))
      : new Response(typeof reply === "string" ? reply : JSON.stringify(reply), { status })
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function verifyMatchingEvidence(onAlertResult = vi.fn()) {
  render(<EvidenceUploadVerification currentCategory="urban" recipients={mockRecipients} onAlertResult={onAlertResult} />);
  fireEvent.click(screen.getByText(/✓ Test Matching Evidence/i));
  fireEvent.click(screen.getByText(/🔍 Verify Evidence against Satellite Data/i));
  await waitFor(() => expect(onAlertResult).toHaveBeenCalledTimes(1), { timeout: 5000 });
  return onAlertResult;
}

describe("EvidenceUploadVerification Component", () => {
  beforeEach(() => {
    mockEmailServer();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the evidence verification portal heading and description", () => {
    render(
      <EvidenceUploadVerification
        currentCategory="urban"
        recipients={mockRecipients}
      />
    );

    expect(screen.getByText(/INTELLIGENT EVIDENCE CROSS-VERIFICATION/i)).toBeInTheDocument();
    expect(screen.getByText(/Upload Ground Evidence & Satellite AI Verification/i)).toBeInTheDocument();
    expect(screen.getByText(/SMTP Dispatch Relay/i)).toBeInTheDocument();
  });

  it("strictly enforces zero city examples in input placeholders", () => {
    render(
      <EvidenceUploadVerification
        currentCategory="urban"
        recipients={mockRecipients}
      />
    );

    const input = screen.getByPlaceholderText("Enter location name or area of interest");
    expect(input).toBeInTheDocument();
    expect(input.getAttribute("placeholder")).not.toMatch(/pune|amravati|delhi|jaipur|e\.g\./i);
  });

  it("allows switching incident categories (urban, flood, landslide)", () => {
    render(
      <EvidenceUploadVerification
        currentCategory="urban"
        recipients={mockRecipients}
      />
    );

    const select = screen.getByDisplayValue("Illegal Urban Encroachment");
    fireEvent.change(select, { target: { value: "flood" } });
    expect(screen.getByDisplayValue("Flood Inundation & Overflow")).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "landslide" } });
    expect(screen.getByDisplayValue("Landslide & Slope Collapse")).toBeInTheDocument();
  });

  it("handles the matching evidence workflow and confirms the alert email was sent", async () => {
    const onAlertResult = vi.fn();
    render(
      <EvidenceUploadVerification
        currentCategory="urban"
        recipients={mockRecipients}
        onAlertResult={onAlertResult}
      />
    );

    // 1. Click sample matching evidence button
    const testMatchBtn = screen.getByText(/✓ Test Matching Evidence/i);
    fireEvent.click(testMatchBtn);

    expect(screen.getByText(/ground_illegal_construction_photo\.jpg/i)).toBeInTheDocument();

    // 2. Click verify action button
    const verifyBtn = screen.getByText(/🔍 Verify Evidence against Satellite Data/i);
    fireEvent.click(verifyBtn);

    // 3. Verify analyzing pipeline appears
    expect(screen.getByText(/Satellite Verification Pipeline in Progress/i)).toBeInTheDocument();

    // 4. Wait for match outcome
    await waitFor(
      () => {
        expect(screen.getByText(/VERIFIED BY SATELLITE INTELLIGENCE/i)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    expect(screen.getByText(/Ground Evidence Confirmed by Satellite Ground Observation/i)).toBeInTheDocument();
    expect(await screen.findByText(/✓ Alert email sent to authorities/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Authority recipients listed
    expect(screen.getAllByText(/mishrasakshamm14@gmail.com/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/shettysoumya20032@gmail.com/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/jeeapriltest@gmail.com/i).length).toBeGreaterThan(0);

    expect(onAlertResult).toHaveBeenCalledWith(expect.stringMatching(/Alert email sent to/), true);
  }, 15000);

  it("says the alert was NOT sent when the email fails", async () => {
    mockEmailServer({ configured: false, status: 500, body: { success: false, status: "FAILED", error: "Mail login failed." } });
    const onAlertResult = await verifyMatchingEvidence();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Alert email NOT sent/);
    expect(alert).toHaveTextContent(/Mail login failed\. Contact the authorities directly/);
    expect(screen.getAllByText(/— Not sent/)).toHaveLength(3);
    expect(document.body).not.toHaveTextContent(/250 OK|Delivered|Dispatch confirmed|Alert email sent/i);
    expect(onAlertResult).toHaveBeenCalledWith(expect.stringMatching(/NOT sent/), false);
  }, 15000);

  it("says the alert was NOT sent when the site has no email server", async () => {
    mockEmailServer({ status: 404, body: "<html>Not found</html>" });
    const onAlertResult = await verifyMatchingEvidence();

    expect(await screen.findByRole("alert")).toHaveTextContent(/This site has no email service running/);
    expect(onAlertResult).toHaveBeenCalledWith(expect.stringMatching(/NOT sent/), false);
  }, 15000);

  it("shows which recipients were not reached when only some emails fail", async () => {
    mockEmailServer({ status: 500, body: { success: false, status: "PARTIAL", error: "Refused.", failedRecipients: ["jeeapriltest@gmail.com"] } });
    const onAlertResult = await verifyMatchingEvidence();

    expect(await screen.findByRole("alert")).toHaveTextContent(/NOT sent to some authorities/);
    const status = Object.fromEntries(screen.getAllByRole("listitem").map((li) => li.textContent!.split(" — ")));
    expect(status).toEqual({
      "mishrasakshamm14@gmail.com": "Sent",
      "shettysoumya20032@gmail.com": "Sent",
      "jeeapriltest@gmail.com": "Not sent"
    });
    expect(onAlertResult).toHaveBeenCalledWith(expect.any(String), false);
  }, 15000);

  it("shows whether the email relay is really set up", async () => {
    const { unmount } = render(<EvidenceUploadVerification currentCategory="urban" recipients={mockRecipients} />);
    expect(await screen.findByText(/Status: CONFIGURED/)).toBeInTheDocument();
    unmount();

    mockEmailServer({ configured: false });
    render(<EvidenceUploadVerification currentCategory="urban" recipients={mockRecipients} />);
    expect(await screen.findByText(/Status: OFFLINE/)).toBeInTheDocument();
  });

  it("handles the non-matching evidence workflow with automatic discard and zero alerts", async () => {
    const onAlertResult = vi.fn();
    render(
      <EvidenceUploadVerification
        currentCategory="urban"
        recipients={mockRecipients}
        onAlertResult={onAlertResult}
      />
    );

    // 1. Click sample non-matching button
    const testMismatchBtn = screen.getByText(/✕ Test Non-Matching/i);
    fireEvent.click(testMismatchBtn);

    expect(screen.getByText(/unrelated_offsite_photo_test\.jpg/i)).toBeInTheDocument();

    // 2. Click verify action button
    const verifyBtn = screen.getByText(/🔍 Verify Evidence against Satellite Data/i);
    fireEvent.click(verifyBtn);

    // 3. Wait for discard outcome
    await waitFor(
      () => {
        expect(screen.getAllByText(/SUBMISSION AUTOMATICALLY DISCARDED/i).length).toBeGreaterThan(0);
      },
      { timeout: 8000 }
    );

    expect(screen.getByText(/Satellite Cross-Verification Failed/i)).toBeInTheDocument();
    expect(screen.getByText(/Safeguard Policy: Zero Alerts Transmitted/i)).toBeInTheDocument();
    expect(screen.getByText(/no alert emails were sent to authorities/i)).toBeInTheDocument();

    // Zero alerts sent callback
    expect(onAlertResult).not.toHaveBeenCalled();
  }, 15000);

  it("clears evidence state when user clicks Remove", () => {
    render(
      <EvidenceUploadVerification
        currentCategory="urban"
        recipients={mockRecipients}
      />
    );

    const testMatchBtn = screen.getByText(/✓ Test Matching Evidence/i);
    fireEvent.click(testMatchBtn);
    expect(screen.getByText(/ground_illegal_construction_photo\.jpg/i)).toBeInTheDocument();

    const removeBtn = screen.getByText(/✕ Remove/i);
    fireEvent.click(removeBtn);

    expect(screen.queryByText(/ground_illegal_construction_photo\.jpg/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Click to select or drag & drop evidence image/i)).toBeInTheDocument();
  });
});
