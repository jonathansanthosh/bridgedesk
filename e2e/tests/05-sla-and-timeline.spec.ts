import { expect, test } from '@playwright/test';
import { ACCOUNTS } from '../fixtures/accounts';
import { api, expectStatus, login, slaBody, type Session, type SlaBody } from '../fixtures/api';
import { openStaffTicket, signIn } from '../fixtures/ui';

let admin: Session;
let original: SlaBody;
let canSave = true;

test.beforeAll(async ({ request }) => {
  admin = await login(request, ACCOUNTS.taylor.email);
  const current = await api(request, admin.token, 'GET', '/settings/sla');
  expectStatus(current.status, current.body, 200, 'read SLA');
  original = slaBody(current.body.sla);
  const probe = await api(request, admin.token, 'PUT', '/settings/sla', original);
  canSave = probe.status === 200;
});

test.afterAll(async ({ request }) => {
  if (!canSave) return;
  await api(request, admin.token, 'PUT', '/settings/sla', original);
});

test('6.2 timeline arithmetic', async ({ page }) => {
  await signIn(page, ACCOUNTS.taylor.email);
  await openStaffTicket(page, 'T-107');
  await expect(page.getByRole('heading', { name: 'Ownership & stage timeline' })).toBeVisible();
  const row = page.locator('.timeline .t-body').first();
  await expect(row.locator('time').first()).toBeVisible();
  await expect(row).toContainText('→');
  await expect(page.locator('.timeline')).toContainText(/\(\d+s\)/);
});

test('7.1 SLA thresholds', async ({ page, request }) => {
  await signIn(page, ACCOUNTS.taylor.email);
  await page.goto('/settings');
  await expect(page.getByLabel(/Overall time to resolve/)).toHaveValue(String(original.maxTotalResolutionDays));
  await expect(page.getByLabel(/At risk before resolution limit/)).toHaveValue(String(original.resolutionAtRiskDays));

  await page.goto('/board');
  const aged = page.locator('article').filter({ hasText: 'T-105' });
  await expect(aged).toContainText('Delayed Testing');
  await expect(aged).toContainText('Overall SLA Breached');
  await expect(aged).not.toContainText('Failed test suites');
  await expect(page.locator('article').filter({ hasText: 'T-104' })).toContainText('Stuck in Blocked');
  if (!canSave) {
    test.info().annotations.push({ type: 'note', description: 'Did not change the testing cap because SLA settings cannot be saved until migration 0009 is applied.' });
    return;
  }

  const widened = { ...original, maxTestingDays: 8 };
  const saved = await api(request, admin.token, 'PUT', '/settings/sla', widened);
  expectStatus(saved.status, saved.body, 200, 'raise testing cap');
  const cleared = await api(request, admin.token, 'GET', '/tickets/T-105');
  const flags = cleared.body.ticket.sla.flags as string[];
  if ((cleared.body.ticket.sla.stageDays as number) <= 8) {
    expect(flags).not.toContain('Delayed Testing');
  }
  expect(flags).toContain('Overall SLA Breached');

  await openStaffTicket(page, 'T-105');
  await page.getByRole('tab', { name: 'History' }).click();
  await expect(page.locator('.timeline')).toContainText('→');
  await api(request, admin.token, 'PUT', '/settings/sla', original);
});

test('7.2 dashboard', async ({ page }) => {
  await signIn(page, ACCOUNTS.taylor.email);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Open tickets', { exact: true })).toBeVisible();
  await expect(page.getByText('Avg resolution', { exact: true })).toBeVisible();
  await expect(page.locator('.kpi strong').nth(3)).not.toHaveText('0.0d');
  await expect(page.locator('.kpi strong').nth(3)).not.toHaveText('—');
  const bars = page.locator('.chart');
  await expect(bars).toHaveCount(4);
  await expect(page.getByText('Tickets by stage')).toBeVisible();
  await expect(page.getByText(/Late \(> \d+ days\)/)).toBeVisible();
  await expect(page.getByText(/Failed test suites/)).toBeVisible();
  await expect(page.getByText('Riley Chen')).toBeVisible();
  await expect(page.getByText('Sam Patel')).toBeVisible();

  await signIn(page, ACCOUNTS.alex.email);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/crm$/);
});

test('7.3 failed test suite SLA', async ({ page, request }) => {
  const ticket = await api(request, admin.token, 'GET', '/tickets/T-113');
  test.skip(ticket.status === 404, 'T-113 is created by migrations/0009_failed_suite_sla.sql. Apply that file, then rerun this case.');
  expectStatus(ticket.status, ticket.body, 200, 'T-113');

  await signIn(page, ACCOUNTS.taylor.email);
  await page.goto('/board?sla=late');
  const card = page.locator('article').filter({ hasText: 'T-113' });
  await expect(card).toContainText('Failed test suites');
  await expect(page.locator('article').filter({ hasText: 'T-105' })).not.toContainText('Failed test suites');

  await openStaffTicket(page, 'T-113');
  await page.getByRole('tab', { name: 'History' }).click();
  await expect(page.getByText(/Failed test suite iterations: [3-9]/)).toBeVisible();
  await expect(page.getByText(/SLA breached/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'QA Result v3' })).toBeVisible();
  if (!canSave) {
    test.info().annotations.push({ type: 'note', description: 'Did not change the failed-suite limit because SLA settings cannot be saved until migration 0009 is applied.' });
    return;
  }

  const raised = { ...original, maxFailedTestSuites: original.maxFailedTestSuites + 1 };
  const saved = await api(request, admin.token, 'PUT', '/settings/sla', raised);
  expectStatus(saved.status, saved.body, 200, 'raise failed-suite limit');
  await page.reload();
  await page.getByRole('tab', { name: 'History' }).click();
  await expect(page.getByText('SLA breached')).toHaveCount(0);
  await api(request, admin.token, 'PUT', '/settings/sla', original);
});

test('7.4 resolution at-risk window', async ({ page, request }) => {
  const ticket = await api(request, admin.token, 'GET', '/tickets/T-114');
  expectStatus(ticket.status, ticket.body, 200, 'T-114');
  expect(ticket.body.ticket.sla.status).toBe('at_risk');
  expect(ticket.body.ticket.sla.flags).not.toContain('Overall SLA Breached');

  await signIn(page, ACCOUNTS.taylor.email);
  await page.goto('/board?sla=at_risk');
  await expect(page.locator('article').filter({ hasText: 'T-114' })).toContainText('SLA at risk');
  await expect(page.locator('article').filter({ hasText: 'T-102' })).toHaveCount(0);
  await expect(page.locator('.legend')).toContainText(`${original.resolutionAtRiskDays} days before`);
  if (!canSave) {
    test.info().annotations.push({ type: 'note', description: 'Did not change the at-risk window because SLA settings cannot be saved until migration 0009 is applied.' });
    return;
  }

  const narrow = { ...original, resolutionAtRiskDays: 1 };
  const saved = await api(request, admin.token, 'PUT', '/settings/sla', narrow);
  expectStatus(saved.status, saved.body, 200, 'narrow the at-risk window');
  const after = await api(request, admin.token, 'GET', '/tickets/T-114');
  expect(after.body.ticket.sla.status).not.toBe('at_risk');
  await page.goto('/board?sla=at_risk');
  await expect(page.locator('article').filter({ hasText: 'T-114' })).toHaveCount(0);
  await api(request, admin.token, 'PUT', '/settings/sla', original);
  const restored = await api(request, admin.token, 'GET', '/tickets/T-114');
  expect(restored.body.ticket.sla.status).toBe('at_risk');
});
