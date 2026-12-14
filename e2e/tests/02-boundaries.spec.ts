import { expect, test } from '@playwright/test';
import { ACCOUNTS } from '../fixtures/accounts';
import { openCustomerTicket, openStaffTicket, signIn } from '../fixtures/ui';

test('1.2 customer boundary', async ({ page }) => {
  await signIn(page, ACCOUNTS.alex.email);
  await expect(page.getByRole('link', { name: 'My requests' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Board' })).toHaveCount(0);

  for (const path of ['/board', '/settings', '/dashboard']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/crm$/);
  }

  await openCustomerTicket(page, 'T-103');
  await expect(page.getByText('Invalid Signature')).toBeVisible();
  await expect(page.getByText('trailing CRLF')).toHaveCount(0);
  await expect(page.getByText('For the developer team')).toHaveCount(0);
  await expect(page.getByText('QA Result')).toHaveCount(0);
  await expect(page.locator('.prio')).toHaveCount(0);
  await expect(page.locator('.meta .stage')).toHaveText('In Progress');

  await openCustomerTicket(page, 'T-105');
  await expect(page.locator('.meta .stage')).toHaveText('In Progress');
  await expect(page.getByText('We are working on this.')).toBeVisible();
  await expect(page.getByText('QA Result')).toHaveCount(0);
});

test('1.3 who can take a ticket', async ({ page }) => {
  await signIn(page, ACCOUNTS.sam.email);
  await page.goto('/board');
  await expect(page.getByRole('region', { name: 'New' })).toHaveCount(0);
  const backlog = page.getByRole('region', { name: 'Backlog' }).locator('article').filter({ hasText: 'T-102' });
  await expect(backlog).toContainText('Unassigned');
  await expect(backlog.getByRole('button', { name: 'Pick Up Ticket' })).toHaveCount(0);
  await expect(backlog.getByRole('button', { name: 'Take Ownership' })).toHaveCount(0);

  await signIn(page, ACCOUNTS.riley.email);
  await page.goto('/board');
  const rileyCard = page.getByRole('region', { name: 'Backlog' }).locator('article').filter({ hasText: 'T-102' });
  await expect(rileyCard.getByRole('button', { name: 'Pick Up Ticket' })).toBeVisible();
  await openStaffTicket(page, 'T-101');
  await expect(page.getByRole('button', { name: 'Take Ownership' })).toHaveCount(0);
  await expect(page.getByLabel('Move to')).toHaveCount(0);
});

test('2.4 assignee groups on the board and in the inbox', async ({ page }) => {
  await signIn(page, ACCOUNTS.sam.email);
  await page.goto('/board');
  await expect(page.getByText('Team', { exact: true })).toHaveCount(0);
  const assignee = page.getByLabel('Assignee filter');
  await expect(assignee.locator('optgroup[label="Developer"]')).toContainText('Casey Brooks');
  await expect(assignee.locator('optgroup[label="Developer"]')).toContainText('Riley Chen');
  await expect(assignee.locator('optgroup[label="Support/QA"]')).toContainText('Jordan Lee');
  await assignee.selectOption({ label: 'Riley Chen' });
  await expect(page.locator('article').filter({ hasText: 'T-103' })).toBeVisible();
  await expect(page.locator('article').filter({ hasText: 'T-104' })).toHaveCount(0);

  await page.goto('/crm');
  await page.getByRole('button', { name: 'Sort' }).click();
  const inboxAssignee = page.getByLabel('Assignee filter');
  await expect(inboxAssignee.locator('option', { hasText: 'My tickets' })).toHaveCount(1);
  await expect(inboxAssignee.locator('optgroup[label="Developer"]')).toBeAttached();
  await inboxAssignee.selectOption({ label: 'Riley Chen' });
  await expect(page.locator('.inbox-item').filter({ hasText: 'T-103' })).toBeVisible();
  await expect(page.locator('.inbox-item').filter({ hasText: 'T-101' })).toHaveCount(0);
});
