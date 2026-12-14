import { expect, type Locator, type Page } from '@playwright/test';
import { PASSWORD } from './accounts';

export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.evaluate(() => localStorage.removeItem('bridgedesk_token'));
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Logout' }).click();
  await page.waitForURL(/\/login$/);
}

/** A signed-out visit to a staff route is sent to the login page by the app. */
export async function expectSignedOut(page: Page, path: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 5_000 }).catch((error: unknown) => {
      const message = String(error);
      if (!message.includes('ERR_ABORTED') && !message.includes('interrupted') && !message.includes('Timeout')) throw error;
    });
    if (/\/login$/.test(page.url())) return;
  }
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
}

export async function openStaffTicket(page: Page, id: string): Promise<void> {
  await page.goto(`/tickets/${id}`);
  await expect(page.locator('.meta .mono')).toHaveText(id);
}

export async function openCustomerTicket(page: Page, id: string): Promise<void> {
  await page.goto(`/crm/${id}`);
  await expect(page.locator('.meta .mono')).toHaveText(id);
}

export function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

export async function takeOwnership(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Take Ownership' }).click();
  await dialog(page).getByRole('button', { name: 'Take Ownership' }).click();
  await expect(dialog(page)).toBeHidden();
}

export async function pickUp(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pick Up Ticket' }).click();
  await dialog(page).getByRole('button', { name: 'Pick Up Ticket' }).click();
  await expect(dialog(page)).toBeHidden();
}

export async function chooseMove(page: Page, value: string): Promise<void> {
  await page.getByLabel('Move to').selectOption(value);
  await expect(dialog(page)).toBeVisible();
}

export async function expectStage(page: Page, stage: string): Promise<void> {
  await expect(page.locator('.meta .stage')).toHaveText(stage);
}

export async function sendStaffReply(page: Page, text: string, internal = false): Promise<void> {
  await page.getByLabel('Reply').fill(text);
  if (internal) await page.getByRole('checkbox', { name: 'Internal note' }).check();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(text)).toBeVisible();
}

const LONG = 'This sentence is long enough for the field that requires fifteen characters.';

export async function fillFixDocument(page: Page, background: string): Promise<void> {
  const box = dialog(page);
  await box.getByLabel('Background').fill(background);
  await box.getByLabel('Context').fill(LONG);
  await box.getByLabel('Steps to test').fill(LONG);
  await box.getByLabel('Suggested acceptance criteria').fill(LONG);
}

export async function fillQa(page: Page, overall: 'PASS' | 'FAIL', summary: string, nextSteps?: string): Promise<void> {
  const box = dialog(page);
  await box.getByLabel('Fix document').selectOption({ index: 1 });
  await box.getByLabel('Overall result').selectOption(overall);
  await box.getByLabel('Overall summary').fill(summary);
  if (nextSteps) await box.getByLabel('Next steps').fill(nextSteps);
  await box.getByLabel('Actual result').fill(summary);
  await box.getByLabel('Evaluation').selectOption(overall);
}
