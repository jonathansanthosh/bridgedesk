import { expect, test } from '@playwright/test';
import { ACCOUNTS } from '../fixtures/accounts';
import { api, expectStatus, login, sessions, type Session } from '../fixtures/api';

let people: Record<keyof typeof ACCOUNTS, Session>;

test.beforeAll(async ({ request }) => {
  people = await sessions(request);
});

test('8.1 signed-out requests are rejected', async ({ request }) => {
  const tickets = await api(request, undefined, 'GET', '/tickets');
  expectStatus(tickets.status, tickets.body, 401, 'tickets without a token');
  const dashboard = await api(request, undefined, 'GET', '/dashboard');
  expectStatus(dashboard.status, dashboard.body, 401, 'dashboard without a token');
  const bad = await login(request, ACCOUNTS.alex.email, 'not-the-password').catch((error: Error) => error);
  expect(String(bad)).toContain('401');
});

test('8.2 customers and non-admins cannot call staff or admin APIs', async ({ request }) => {
  const customerDashboard = await api(request, people.alex.token, 'GET', '/dashboard');
  expectStatus(customerDashboard.status, customerDashboard.body, 403, 'customer dashboard');
  const customerSettings = await api(request, people.alex.token, 'GET', '/settings/sla');
  expectStatus(customerSettings.status, customerSettings.body, 403, 'customer settings');
  const customerUsers = await api(request, people.alex.token, 'GET', '/users');
  expectStatus(customerUsers.status, customerUsers.body, 403, 'customer user list');
  const supportSettings = await api(request, people.sam.token, 'PUT', '/settings/sla', {
    maxTotalResolutionDays: 20,
    maxTestingDays: 5,
    maxInProgressDays: 10,
    maxBlockedDays: 3,
    deployedAcceptanceWindowDays: 7,
    maxFailedTestSuites: 3,
    resolutionAtRiskDays: 4,
  });
  expectStatus(supportSettings.status, supportSettings.body, 403, 'support cannot save SLA');
  const developerDashboard = await api(request, people.riley.token, 'GET', '/dashboard');
  expectStatus(developerDashboard.status, developerDashboard.body, 403, 'developer dashboard');
  const developerSettings = await api(request, people.riley.token, 'GET', '/settings/sla');
  expectStatus(developerSettings.status, developerSettings.body, 403, 'developer settings');
  const supportDashboard = await api(request, people.sam.token, 'GET', '/dashboard');
  expectStatus(supportDashboard.status, supportDashboard.body, 403, 'support dashboard');

  const outsider = await api(request, undefined, 'POST', '/auth/register', {
    fullName: 'E2E Outsider',
    email: `e2e.outsider.${Date.now()}@demo.io`,
    password: 'Password123!',
    role: 'customer',
    companyName: 'Other Goods',
    companyRole: 'Buyer',
  });
  expectStatus(outsider.status, outsider.body, 201, 'second customer');
  const hidden = await api(request, outsider.body.token, 'GET', '/tickets/T-101');
  expectStatus(hidden.status, hidden.body, 404, 'another customer cannot read Alex ticket');
});

test('8.3 a role cannot force another role action', async ({ request }) => {
  const created = await api(request, people.alex.token, 'POST', '/tickets', {
    title: `E2E access ${Date.now()}`,
    description: 'A ticket used only to prove a direct API call cannot skip the role rules.',
    productArea: 'General',
    productType: 'Access check',
    priority: 'critical',
  });
  expectStatus(created.status, created.body, 201, 'customer create');
  const id = created.body.ticket.id as string;
  expect(created.body.ticket.priority).toBeUndefined();
  expect(created.body.ticket.stage).toBeUndefined();

  const staffView = await api(request, people.sam.token, 'GET', `/tickets/${id}`);
  expect(staffView.body.ticket.priority).toBe('medium');

  const devClaim = await api(request, people.riley.token, 'POST', `/tickets/${id}/actions`, { type: 'claim' });
  expectStatus(devClaim.status, devClaim.body, 403, 'developer claim on New');
  const customerClaim = await api(request, people.alex.token, 'POST', `/tickets/${id}/actions`, { type: 'claim' });
  expectStatus(customerClaim.status, customerClaim.body, 403, 'customer claim');
  const adminMessage = await api(request, people.taylor.token, 'POST', `/tickets/${id}/messages`, { body: 'Admin should not reply.' });
  expectStatus(adminMessage.status, adminMessage.body, 403, 'admin reply');

  const claim = await api(request, people.sam.token, 'POST', `/tickets/${id}/actions`, { type: 'claim' });
  expectStatus(claim.status, claim.body, 200, 'support claim');
  const escalated = await api(request, people.sam.token, 'POST', `/tickets/${id}/actions`, {
    type: 'escalate_to_backlog',
    priority: 'low',
    productType: 'Access check',
    whatWentWrong: 'The access check ticket is only here so a developer pickup can be refused to support.',
    stepsToReproduce: 'Call the pickup action as support and expect a refusal.',
  });
  expectStatus(escalated.status, escalated.body, 200, 'escalate');

  const supportPickup = await api(request, people.sam.token, 'POST', `/tickets/${id}/actions`, { type: 'pick_up' });
  expectStatus(supportPickup.status, supportPickup.body, 403, 'support pickup');
  const pickup = await api(request, people.riley.token, 'POST', `/tickets/${id}/actions`, { type: 'pick_up' });
  expectStatus(pickup.status, pickup.body, 200, 'developer pickup');

  const publicDev = await api(request, people.riley.token, 'POST', `/tickets/${id}/messages`, { body: 'A developer public reply.' });
  expectStatus(publicDev.status, publicDev.body, 403, 'developer public reply');
  const customerInternal = await api(request, people.alex.token, 'POST', `/tickets/${id}/messages`, { body: 'A customer internal note.', isInternalNote: true });
  expectStatus(customerInternal.status, customerInternal.body, 403, 'customer internal note');
  const wrongTeam = await api(request, people.riley.token, 'POST', `/tickets/${id}/actions`, { type: 'reassign', assigneeId: people.sam.user.id });
  expectStatus(wrongTeam.status, wrongTeam.body, 400, 'reassign across teams');
  const adminAction = await api(request, people.taylor.token, 'POST', `/tickets/${id}/actions`, { type: 'mark_resolved', resolutionSummary: 'An admin cannot close this ticket.' });
  expectStatus(adminAction.status, adminAction.body, 403, 'admin action');
});

test('8.4 a customer response never includes internal fields', async ({ request }) => {
  const own = await api(request, people.alex.token, 'GET', '/tickets');
  expectStatus(own.status, own.body, 200, 'customer list');
  for (const ticket of own.body.tickets as Array<Record<string, unknown>>) {
    expect(ticket.priority).toBeUndefined();
    expect(ticket.assignee).toBeUndefined();
    expect(ticket.stage).toBeUndefined();
    expect(ticket.fixDocuments).toBeUndefined();
    expect(ticket.qaResults).toBeUndefined();
  }

  const detail = await api(request, people.alex.token, 'GET', '/tickets/T-103');
  expectStatus(detail.status, detail.body, 200, 'own ticket');
  const text = JSON.stringify(detail.body);
  expect(text).toContain('Invalid Signature');
  expect(text).not.toContain('trailing CRLF');
  expect(text).not.toContain('fixDocuments');
  expect(text).not.toContain('qaResults');
  expect(text).not.toContain('"priority"');
  expect(detail.body.ticket.stage).toBeUndefined();
  expect(detail.body.ticket.assignee).toBeUndefined();

  const staff = await api(request, people.riley.token, 'GET', '/tickets/T-103');
  expectStatus(staff.status, staff.body, 200, 'developer sees the internal note');
  expect(JSON.stringify(staff.body)).toContain('trailing CRLF');
});
