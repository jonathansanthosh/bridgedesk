import { expect, test } from '@playwright/test';
import { ACCOUNTS } from '../fixtures/accounts';
import { sessions, walkToDeployed } from '../fixtures/api';
import {
  chooseMove,
  dialog,
  expectStage,
  fillFixDocument,
  fillQa,
  openCustomerTicket,
  openStaffTicket,
  pickUp,
  sendStaffReply,
  signIn,
  takeOwnership,
} from '../fixtures/ui';

const stamp = Date.now();
const exportTitle = `E2E export ${stamp}`;
const invoiceTitle = `E2E invoice ${stamp}`;
let exportId = '';
let invoiceId = '';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

test('2.1 intake from the customer and from support', async ({ page }) => {
  await signIn(page, ACCOUNTS.alex.email);
  await page.getByRole('button', { name: 'New request' }).click();
  await expect(page.getByLabel('Priority')).toHaveCount(0);
  await page.getByLabel('Title').fill(exportTitle);
  await page.getByLabel('Description').fill('The monthly export control never finishes and the page stays busy.');
  await page.getByLabel('Product name').fill('Monthly export');
  await page.getByLabel('Product section').selectOption('Reporting');
  await page.getByRole('button', { name: 'Submit ticket' }).click();
  const customerNotice = page.locator('.banner.ok');
  await expect(customerNotice).toContainText(/T-\d+ is in New/);
  exportId = ((await customerNotice.textContent()) || '').match(/T-\d+/)?.[0] || '';
  expect(exportId).toMatch(/^T-\d+$/);
  const customerRow = page.locator('.inbox-item').filter({ hasText: exportId });
  await expect(customerRow.locator('.stage')).toHaveText('Received');
  await expect(customerRow.locator('.prio')).toHaveCount(0);

  await signIn(page, ACCOUNTS.sam.email);
  await page.getByRole('button', { name: 'Log ticket for a customer' }).click();
  await expect(page.locator('optgroup[label="Northwind Commerce"] option')).toContainText('Alex Rivera');
  await page.getByLabel('Customer').selectOption({ label: 'Alex Rivera · customer@demo.io' });
  await expect(page.getByLabel('Priority')).toHaveValue('medium');
  await page.getByLabel('Title').fill(invoiceTitle);
  await page.getByLabel('Description').fill('Customer called and needs the billing address changed on the next invoice.');
  await page.getByLabel('Product name').fill('Invoices');
  await page.getByLabel('Product section').selectOption('Billing');
  await page.getByRole('button', { name: 'Submit ticket' }).click();
  const supportNotice = page.locator('.banner.ok');
  await expect(supportNotice).toContainText(/T-\d+ is in New/);
  invoiceId = ((await supportNotice.textContent()) || '').match(/T-\d+/)?.[0] || '';
  const staffRow = page.locator('.inbox-item').filter({ hasText: invoiceId });
  await expect(staffRow.locator('.stage')).toHaveText('New');
  await expect(staffRow.locator('.prio')).toHaveText('Medium');

  await page.goto('/board');
  await expect(page.getByRole('region', { name: 'New' })).toHaveCount(0);
  await expect(page.getByText(exportTitle)).toHaveCount(0);
  await expect(page.getByText(invoiceTitle)).toHaveCount(0);
});

test('2.2 direct resolution', async ({ page }) => {
  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, invoiceId);
  await expect(page.getByLabel('Reassign')).toHaveCount(0);
  await takeOwnership(page);
  await expect(page.getByLabel('Reassign')).toBeVisible();
  await sendStaffReply(page, 'Open Billing, choose the invoice profile, and save the new address.');

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, invoiceId);
  await expect(page.getByText('Open Billing, choose the invoice profile, and save the new address.')).toBeVisible();
  await expect(page.getByText('Sam Patel')).toHaveCount(0);
  await page.getByLabel('Reply').fill('That worked, thank you!');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByText('That worked, thank you!')).toBeVisible();

  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, invoiceId);
  await chooseMove(page, 'mark_resolved:Resolved');
  await dialog(page).getByLabel('Resolution note').fill('Customer confirmed the billing address update instructions worked.');
  await dialog(page).getByRole('button', { name: 'Move to Resolved' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Done');
  await expect(page.getByRole('heading', { name: 'Ownership & stage timeline' })).toBeVisible();
  await expect(page.locator('.timeline')).toContainText('→');

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, invoiceId);
  await expect(page.getByText('This ticket is closed.')).toBeVisible();
  await expect(page.getByLabel('Reply')).toHaveCount(0);
});

test('2.3 escalate to backlog', async ({ page }) => {
  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, exportId);
  await takeOwnership(page);
  await page.getByLabel('Priority').selectOption('urgent');
  await page.getByRole('button', { name: 'Update Priority' }).click();
  await expect(page.locator('.meta .prio')).toHaveText('Urgent');

  await chooseMove(page, 'escalate_to_backlog:Backlog');
  await dialog(page).getByLabel('What went wrong').fill('short');
  await expect(dialog(page).getByRole('button', { name: 'Escalate to developers' })).toBeDisabled();
  await dialog(page).getByLabel('What went wrong').fill('The monthly export button spins and never downloads a file.');
  await dialog(page).getByLabel('Steps to reproduce').fill('Open Reports, choose last month, click Export, and wait 30 seconds.');
  await dialog(page).getByRole('button', { name: 'Escalate to developers' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Backlog');
  await expect(page.getByRole('heading', { name: 'For the developer team' })).toBeVisible();
  await expect(page.getByText('The monthly export button spins and never downloads a file.')).toBeVisible();

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, exportId);
  await expect(page.getByText('Product: Monthly export')).toBeVisible();
  await expect(page.getByText('never downloads a file')).toHaveCount(0);
  await expect(page.locator('.meta .stage')).toHaveText('In Progress');
});

test('3.1 pick up', async ({ page }) => {
  await signIn(page, ACCOUNTS.riley.email);
  await page.goto('/board');
  const card = page.getByRole('region', { name: 'Backlog' }).locator('article').filter({ hasText: exportId });
  await card.getByRole('button', { name: 'Pick Up Ticket' }).click();
  await dialog(page).getByRole('button', { name: 'Pick Up Ticket' }).click();
  await expect(dialog(page)).toBeHidden();

  await openStaffTicket(page, exportId);
  await expectStage(page, 'In Progress');
  await expect(page.locator('.timers')).toContainText('Riley Chen (dev)');
  await expect(page.getByText(/In this stage for/)).toBeVisible();

  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, exportId);
  await expect(page.getByLabel('Move to')).toBeVisible();
  const moves = await page.getByLabel('Move to').locator('option').allTextContents();
  expect(moves).toContain('Resolved');
  expect(moves).not.toContain('Blocked');
  expect(moves).not.toContain('Testing');
  await expect(page.getByRole('button', { name: 'Pick Up Ticket' })).toHaveCount(0);
  await expect(page.getByLabel('Reassign')).toHaveCount(0);
});

test('3.2 reassignment stays inside the team', async ({ page }) => {
  await signIn(page, ACCOUNTS.casey.email);
  await openStaffTicket(page, exportId);
  await expect(page.getByLabel('Move to')).toHaveCount(0);
  const reassign = page.getByLabel('Reassign');
  await expect(reassign.locator('option', { hasText: 'Casey Brooks' })).toHaveCount(1);
  const options = await reassign.locator('option').allTextContents();
  expect(options).not.toContain('Riley Chen');
  await page.getByLabel('Reassign').selectOption({ label: 'Casey Brooks' });
  await page.getByRole('button', { name: 'Reassign', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Reassign' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('.timers')).toContainText('Casey Brooks (dev)');
});

test('3.3 blocked reason', async ({ page }) => {
  await signIn(page, ACCOUNTS.casey.email);
  await openStaffTicket(page, exportId);
  await chooseMove(page, 'mark_blocked:Blocked');
  await dialog(page).getByLabel('Blocked note').fill('stuck');
  await expect(dialog(page).getByRole('button', { name: 'Move to Blocked' })).toBeDisabled();
  await expect(dialog(page)).toContainText('5/10');
  await dialog(page).getByLabel('Blocked note').fill('Blocked awaiting staging API rate-limit increase from vendor');
  await dialog(page).getByRole('button', { name: 'Move to Blocked' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Blocked');

  await page.goto('/board');
  await expect(page.getByRole('region', { name: 'Blocked' }).locator('article').filter({ hasText: exportId })).toContainText('rate-limit');

  await openStaffTicket(page, exportId);
  await chooseMove(page, 'resume:In Progress');
  await dialog(page).getByRole('button', { name: 'Move to In Progress' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'In Progress');
  await expect(page.locator('.timeline')).toContainText('Blocked → In Progress');
});

test('4.1 fix documentation', async ({ page }) => {
  await signIn(page, ACCOUNTS.casey.email);
  await openStaffTicket(page, exportId);
  await chooseMove(page, 'submit_to_testing:Testing');
  await fillFixDocument(page, 'too short');
  await expect(dialog(page).getByRole('button', { name: 'Move to Testing' })).toBeDisabled();
  await fillFixDocument(page, 'CSV export of a long date range loaded every row into memory and timed out.');
  await dialog(page).getByRole('button', { name: 'Move to Testing' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Testing');
  await expect(page.locator('.timers')).toContainText('Unassigned');
  await page.getByRole('tab', { name: 'Fix Docs' }).click();
  await page.getByRole('button', { name: 'Show Docs v1' }).click();
  await expect(dialog(page)).toContainText('Casey Brooks (dev)');
  await expect(dialog(page)).toContainText('loaded every row into memory');
});

test('4.2 QA fail', async ({ page }) => {
  await signIn(page, ACCOUNTS.jordan.email);
  await openStaffTicket(page, exportId);
  await takeOwnership(page);
  await page.getByRole('tab', { name: 'Fix Docs' }).click();
  await page.getByRole('button', { name: 'Show Docs v1' }).click();
  await expect(dialog(page)).toContainText('loaded every row into memory');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toBeHidden();

  await chooseMove(page, 'qa_review:In Progress');
  await fillQa(page, 'FAIL', 'Streamed export works for 10k rows, but the UTF-8 BOM header is missing in Excel.', 'Add a UTF-8 BOM and submit a new fix document.');
  await dialog(page).getByRole('button', { name: 'Move to In Progress' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'In Progress');
  await expect(page.locator('.timers')).toContainText('Casey Brooks (dev)');
  await page.getByRole('tab', { name: 'History' }).click();
  await expect(page.getByRole('button', { name: 'QA Result v1' })).toBeVisible();
  await expect(page.getByText('Failed test suite iterations: 1')).toBeVisible();
});

test('4.3 QA pass', async ({ page }) => {
  await signIn(page, ACCOUNTS.casey.email);
  await openStaffTicket(page, exportId);
  await chooseMove(page, 'submit_to_testing:Testing');
  await fillFixDocument(page, 'The streamed CSV was valid UTF-8, but Excel garbled the first column because the file had no byte-order mark.');
  await dialog(page).getByRole('button', { name: 'Move to Testing' }).click();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole('tab', { name: 'Fix Docs' }).click();
  await expect(page.getByRole('button', { name: 'Show Docs v2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show Docs v1' })).toBeVisible();

  await signIn(page, ACCOUNTS.jordan.email);
  await openStaffTicket(page, exportId);
  await takeOwnership(page);
  await chooseMove(page, 'qa_review:Ready to Deploy');
  const options = await dialog(page).getByLabel('Fix document').locator('option').allTextContents();
  expect(options.join(' ')).toContain('v2');
  expect(options.join(' ')).not.toContain('v1');
  await fillQa(page, 'PASS', 'Verified the UTF-8 BOM header and a 25k-row export in Excel and Google Sheets.');
  await expect(dialog(page).getByLabel('Next steps')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Move to Ready to Deploy' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Ready to Deploy');
  await expect(page.locator('.timers')).toContainText('Casey Brooks (dev)');
  await page.getByRole('tab', { name: 'History' }).click();
  await expect(page.getByRole('button', { name: 'QA Result v2' })).toBeVisible();
  await expect(page.getByText('Failed test suite iterations: 1')).toBeVisible();
});

test('4.4 deploy', async ({ page }) => {
  await signIn(page, ACCOUNTS.casey.email);
  await openStaffTicket(page, exportId);
  await chooseMove(page, 'mark_deployed:Deployed');
  await dialog(page).getByLabel('Deployment note').fill('Deployed in release v2.14.3');
  await dialog(page).getByRole('button', { name: 'Move to Deployed' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Deployed');
  await expect(page.locator('.timers')).toContainText('Unassigned');
  await expect(page.locator('.timeline')).toContainText('Deployed in release v2.14.3');
});

test('6.1 internal notes', async ({ page }) => {
  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, exportId);
  await takeOwnership(page);
  await sendStaffReply(page, 'Customer is on legacy shard DB-04; watch timezone offset.', true);
  await expect(page.getByText('Not visible to the customer.')).toBeVisible();

  await signIn(page, ACCOUNTS.riley.email);
  await openStaffTicket(page, exportId);
  await expect(page.getByText('legacy shard DB-04')).toBeVisible();
  await page.getByLabel('Internal note').fill('This looks like a timezone offset, not a code defect.');
  await page.getByRole('button', { name: 'Add internal note' }).click();
  await expect(page.getByText('timezone offset, not a code defect')).toBeVisible();

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, exportId);
  await expect(page.getByText('legacy shard')).toHaveCount(0);
  await expect(page.getByText('not a code defect')).toHaveCount(0);
});

test('5.1 acceptance close', async ({ page }) => {
  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, exportId);
  await sendStaffReply(page, 'The export fix is live in the latest release.');

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, exportId);
  await page.getByLabel('Reply').fill('Tested on our account—exports cleanly now!');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByText('exports cleanly now')).toBeVisible();

  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, exportId);
  await chooseMove(page, 'mark_resolved:Resolved');
  await dialog(page).getByLabel('Resolution note').fill('Customer confirmed the export works on their account.');
  await dialog(page).getByRole('button', { name: 'Move to Resolved' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Done');
  await expect(page.getByLabel('Move to')).toHaveCount(0);
  await expect(page.getByText('This ticket is closed and read-only.')).toBeVisible();
});

test('5.2 rejection', async ({ page, request }) => {
  const people = await sessions(request);
  const prepared = await walkToDeployed(request, people, 'riley', `E2E rejection ${stamp}`);

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, prepared.id);
  await page.getByLabel('Reply').fill('Still broken when filtering by custom date range.');
  await page.getByRole('button', { name: 'Send reply' }).click();

  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, prepared.id);
  await takeOwnership(page);
  await chooseMove(page, 'reject_fix:In Progress');
  await dialog(page).getByLabel('Rejection note').fill('Customer confirmed the custom date range filter still triggers a 500 error in prod');
  await dialog(page).getByRole('button', { name: 'Move to In Progress' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'In Progress');
  await expect(page.locator('.timers')).toContainText('Riley Chen (dev)');
  await expect(page.getByText('500 error in prod').first()).toBeVisible();
});

test('5.3 spawn a linked edge case', async ({ page, request }) => {
  const people = await sessions(request);
  const prepared = await walkToDeployed(request, people, 'casey', `E2E spawn ${stamp}`);

  await signIn(page, ACCOUNTS.alex.email);
  await openCustomerTicket(page, prepared.id);
  await page.getByLabel('Reply').fill('The main export is fixed. Archived fiscal years before 2020 still fail.');
  await page.getByRole('button', { name: 'Send reply' }).click();

  await signIn(page, ACCOUNTS.sam.email);
  await openStaffTicket(page, prepared.id);
  await takeOwnership(page);
  await expect(page.getByLabel('Edge-case summary')).toHaveValue(/Archived fiscal years before 2020/);
  await page.getByRole('button', { name: 'Close & Spawn Linked Edge-Case Ticket' }).click();
  await dialog(page).getByRole('button', { name: 'Close & Spawn' }).click();
  await expect(dialog(page)).toBeHidden();
  await expectStage(page, 'Done');
  const childLink = page.getByText('Opened linked ticket').getByRole('link');
  const childId = await childLink.textContent();
  expect(childId).toMatch(/^T-\d+$/);
  await openStaffTicket(page, childId || '');
  await expectStage(page, 'In Progress');
  await expect(page.locator('.timers')).toContainText('Casey Brooks (dev)');
  await expect(page.getByRole('link', { name: prepared.id })).toBeVisible();
});
