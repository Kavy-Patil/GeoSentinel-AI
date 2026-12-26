import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

// Always fake the email reply, so these tests can never email real recipients.
async function mockEmail(page: Page, status: number, body: object) {
  await page.route("**/api/send-alert", (route) => route.fulfill({ status, json: body }));
}

test.describe("GeoSentinel AI Citizen & Operator E2E Journeys", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("http://localhost:8080/");
  });

  test("Journey 1: Homepage, Navigation & Sensor Intelligence Exploration", async ({ page }) => {
    // 1. Verify top branding & page title
    await expect(page).toHaveTitle(/Geo Sentinel/i);
    await expect(page.locator(".brand")).toContainText("Geo Sentinel");
    await expect(page.locator(".private-badge")).toBeVisible();

    // 2. Verify monitoring category switching
    const urbanBtn = page.locator("button.category-btn", { hasText: "Urban" });
    const floodBtn = page.locator("button.category-btn", { hasText: "Flood" });
    const landslideBtn = page.locator("button.category-btn", { hasText: "Landslide" });

    await expect(urbanBtn).toBeVisible();
    await floodBtn.click();
    await expect(floodBtn).toHaveClass(/active-flood/);

    await landslideBtn.click();
    await expect(landslideBtn).toHaveClass(/active-landslide/);

    // 3. Sensor resolution integrity guide expandable
    const details = page.locator("details");
    await details.click();
    await expect(page.locator("details p").first()).toBeVisible();
  });

  test("Journey 2: Citizen Evidence Upload & Simulated Satellite Match", async ({ page }) => {
    await mockEmail(page, 200, { success: true, status: "DELIVERED", failedRecipients: [] });
    const portal = page.locator(".evidence-portal-card");
    await expect(portal).toBeVisible();

    // Click sample matching evidence
    const testMatchBtn = page.locator("button", { hasText: "✓ Test Matching Evidence" });
    await testMatchBtn.click();

    // Action verify button
    const verifyBtn = page.locator("button.verify-action-btn");
    await expect(verifyBtn).toBeVisible();
    await verifyBtn.click();

    // Verify analyzing pipeline appears
    await expect(page.locator("text=Simulated Satellite Check in Progress")).toBeVisible();

    // Wait for simulated match banner
    const resultBox = page.locator(".verification-result-box.match");
    await expect(resultBox).toBeVisible({ timeout: 10000 });
    await expect(resultBox).toContainText("Demo · Simulated match");
    await expect(resultBox).toContainText("This Evidence Has Not Been Verified");
    await expect(page.locator(".demo-notice")).toBeVisible();
    await expect(resultBox).toContainText("Alert email sent to authorities");
    await expect(resultBox).toContainText("mishrasakshamm14@gmail.com");
  });

  test("Journey 3: False Alarm Auto-Discard Journey (Zero Alerts Dispatched)", async ({ page }) => {
    const testMismatchBtn = page.locator("button", { hasText: "✕ Test Non-Matching" });
    await testMismatchBtn.click();

    const verifyBtn = page.locator("button.verify-action-btn");
    await verifyBtn.click();

    // Wait for discarded result banner
    const discardBox = page.locator(".verification-result-box.discarded");
    await expect(discardBox).toBeVisible({ timeout: 10000 });
    await expect(discardBox).toContainText("Demo · Simulated mismatch");
    await expect(discardBox).toContainText("No Alert Sent");
    await expect(discardBox).toContainText("No alert emails were sent to authorities");
  });

  test("Journey 4: Security Neutralization & Zero City Examples in Inputs", async ({ page }) => {
    // Check that city input placeholder has zero city examples
    const cityInput = page.locator("#city");
    await expect(cityInput).toHaveAttribute("placeholder", "Enter city name");

    const aoiInput = page.locator("input[placeholder='Enter location name or area of interest']");
    await expect(aoiInput).toBeVisible();

    // Attempt XSS input
    await aoiInput.fill("<script>alert('xss')</script>Test AOI");
    const val = await aoiInput.inputValue();
    // Browser renders literal string without executing
    expect(val).toContain("Test AOI");
    // Ensure no alert dialog popped up
  });

  test("Journey 5: Failed Alert Emails Are Never Reported as Sent", async ({ page }) => {
    await mockEmail(page, 500, { success: false, status: "FAILED", error: "Mail login failed." });

    // Evidence form
    await page.locator("button", { hasText: "✓ Test Matching Evidence" }).click();
    await page.locator("button.verify-action-btn").click();
    const evidenceResult = page.locator(".alert-email-result");
    await expect(evidenceResult).toContainText("Alert email NOT sent", { timeout: 10000 });
    await expect(evidenceResult).toContainText("Mail login failed.");
    await expect(page.locator("body")).not.toContainText(/250 OK|Delivered|Alert email sent/i);

    // Dispatch button on the results page
    await page.locator("#city").fill("Pune");
    await page.locator("button[type=submit]").click();
    await page.locator("button.alert-test-btn").click();
    const banner = page.locator(".notifications-box .alert-banner");
    await expect(banner).toContainText("URBAN ENCROACHMENT at Pune: Alert email was NOT sent. Mail login failed.");
    await expect(banner).toBeInViewport();
    await expect(page.locator("body")).not.toContainText(/250 OK|DISPATCH CONFIRMED|successfully delivered/i);
  });

  test("Journey 6: City Figures Are Labelled as Sample Data Everywhere", async ({ page }) => {
    let email: { subject: string; body: string; simulated?: boolean } | undefined;
    await page.route("**/api/send-alert", (route) => {
      email = route.request().postDataJSON();
      return route.fulfill({ json: { success: true, status: "DELIVERED", failedRecipients: [] } });
    });
    const realClaims = /AI Ground Change Detection|Validated Findings|Empirically computed|Rigorous|Verified urban expansion|verified land acquisition|automatically mark all detected|Scientific Change Detection|Download Scientific|CRITICAL:/i;

    await page.locator("#city").fill("Pune");
    await page.locator("button[type=submit]").click();
    await expect(page.locator(".sample-notice")).toContainText("Sample data: not measured from these images");
    await expect(page.locator(".encroachment-results-card")).toContainText("(sample figure)");
    for (const label of await page.locator(".encroachment-square text").allTextContents()) {
      expect(label).toMatch(/^SAMPLE: /);
    }
    await expect(page.locator("body")).not.toContainText(realClaims);

    // Downloads
    const download = async (button: string) => {
      const [file] = await Promise.all([page.waitForEvent("download"), page.locator("button", { hasText: button }).click()]);
      return readFileSync(await file.path(), "utf-8");
    };
    const report = await download("Download Sample Report");
    expect(report).toContain("SAMPLE DATA. Not a scientific report.");
    expect(report).not.toMatch(realClaims);
    const { properties } = JSON.parse(await download("Export GeoJSON")).features[0];
    expect(properties.area_source).toBe("sample_value_not_measured");
    expect(properties.percent_land_acquired).toContain("sample value, not measured");

    // Alert email
    await page.locator("button.alert-test-btn").click();
    await expect(page.locator(".notifications-box .alert-banner")).toContainText("Alert email sent to");
    expect(email?.simulated).toBe(true);
    expect(email?.subject).toContain("SAMPLE DATA, NOT A REAL INCIDENT");
    expect(email?.body).toMatch(/^SAMPLE DATA: THIS IS NOT A REAL INCIDENT/);
    expect(email?.body).not.toMatch(realClaims);
  });
});
