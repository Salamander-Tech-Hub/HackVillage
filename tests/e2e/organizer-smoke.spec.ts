import { expect, test, type APIRequestContext, type Page, type Response } from "@playwright/test";

const PASSWORD = "hackvillage-demo";

test("organizer drives one event from draft through both payouts", async ({ page, playwright }) => {
  const title = `Smoke Sprint ${Date.now()}`;
  const dev = await playwright.request.newContext({ baseURL: "http://127.0.0.1:3000" });
  const judge = await playwright.request.newContext({ baseURL: "http://127.0.0.1:3000" });

  try {
    await signIn(dev, "attendee1@hackvillage.local");
    await signIn(judge, "judge@hackvillage.local");

    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill("organizer@hackvillage.local");
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in to your workspace" }).click();
    await page.getByRole("link", { name: "Create event" }).click();

    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Prize pool (KES)").fill("100000");
    await page.getByLabel("Start date and time").fill("2026-12-10T09:00");
    await page.getByLabel("End date and time").fill("2026-12-12T18:00");
    await page.getByLabel("Problem statement").fill("Ship a small tool that a clinic can actually use.");
    const createdPromise = waitForDraftSave(page);
    await page.getByRole("button", { name: "Save draft" }).click();
    const created = await createdPromise;
    expect(created.ok(), await created.text()).toBeTruthy();
    await expect(page).toHaveURL(/\/organizer\/events\/(?!new(?:\/|$))/);
    const eventId = new URL(page.url()).pathname.split("/").pop() ?? "";
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.getByRole("button", { name: "Fund prize pool" }).click();
    await expect(page.getByText(/Stub mode/)).toBeVisible();
    await page.getByRole("button", { name: "Verify prize (test mode)" }).click();
    await expect(page.getByLabel("Event status: Prize Verified")).toBeVisible();
    await page.getByRole("button", { name: "Publish event" }).click();
    await expect(page.getByLabel("Event status: Live")).toBeVisible();

    const team = await dev.post(`/api/events/${eventId}/teams`, { data: { name: "Smoke Team" } });
    expect(team.ok()).toBeTruthy();
    const teamBody = (await team.json()) as { id: string };
    const submission = await dev.post(`/api/teams/${teamBody.id}/submission`, {
      data: { title: "Smoke Project", repo_url: "https://example.com/smoke" },
    });
    expect(submission.ok()).toBeTruthy();
    const submissionBody = (await submission.json()) as { id: string };
    const recipient = await dev.put("/api/me/payout-recipient", {
      data: { type: "MPESA", account: "254700000111", displayName: "Ada Smoke" },
    });
    expect(recipient.ok()).toBeTruthy();
    const recipientBody = (await recipient.json()) as { recipient: { id: string; maskedAccount: string } };
    expect(recipientBody.recipient.maskedAccount).toContain("****");

    await page.reload();
    await expect(page.getByText("Smoke Project")).toBeVisible();
    await page.getByRole("button", { name: "Start judging" }).click();
    await expect(page.getByLabel("Event status: Judging")).toBeVisible();
    await page.getByPlaceholder("name@example.com").fill("judge@hackvillage.local");
    await page.getByRole("button", { name: "Assign judge" }).click();
    await expect(page.getByText("Judge assigned.")).toBeVisible();

    const feedback = await judge.put(`/api/submissions/${submissionBody.id}/feedback`, {
      data: { points: ["Clear problem", "Working demo", "Believable next step"] },
    });
    expect(feedback.ok()).toBeTruthy();

    await page.getByRole("button", { name: "Refresh" }).first().click();
    await expect(page.getByText("Ready to close")).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Close event" }).click();
    await expect(page.getByLabel("Event status: Closed")).toBeVisible();

    await page.getByRole("checkbox", { name: "Select winner" }).check();
    await page.getByLabel("Rank for Smoke Project").fill("1");
    await page.getByLabel("Prize amount for Smoke Project").fill("100000");
    await page.getByRole("button", { name: "Finalize winners" }).click();
    await expect(page.getByText(/winner saved/i)).toBeVisible();

    const payee = await dev.post(`/api/submissions/${submissionBody.id}/payee`, {
      data: { recipientId: recipientBody.recipient.id },
    });
    expect(payee.ok()).toBeTruthy();
    const handover = await dev.post(`/api/submissions/${submissionBody.id}/milestone`, {
      data: { reportUrl: "https://example.com/handover" },
    });
    expect(handover.ok()).toBeTruthy();

    await page.reload();
    await page.getByRole("button", { name: "Pay instant 50%" }).click();
    await expect(page.getByText("SUCCESS").first()).toBeVisible();
    await page.getByRole("button", { name: "Approve handover" }).click();
    await expect(page.getByText("Handover approved.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Pay milestone 50%" }).click();
    await expect(page.getByText("SUCCESS")).toHaveCount(2);
    await expect(page.getByLabel("Event status: Closed")).toBeVisible();
  } finally {
    await dev.dispose();
    await judge.dispose();
  }
});

async function waitForDraftSave(page: Page): Promise<Response> {
  try {
    return await page.waitForResponse(
      (response) => response.url().endsWith("/api/events") && response.request().method() === "POST",
      { timeout: 20_000 },
    );
  } catch (error) {
    const details = await page.locator(".org-error, [role='alert']").allTextContents();
    throw new Error(
      `Saving the draft did not reach the server at ${page.url()}. ${details.join(" ")}`.trim(),
      { cause: error },
    );
  }
}

async function signIn(api: APIRequestContext, email: string) {
  const response = await api.post("/api/auth/sign-in", {
    data: { email, password: PASSWORD },
  });
  expect(response.ok()).toBeTruthy();
}
