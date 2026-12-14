// Exercises the API against a running local server. It creates tickets and moves them
// through the lifecycle, so run it only on a database you are willing to add sample rows to.
const base = 'http://localhost:4000/api';
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    failed += 1;
    console.error('FAIL', message);
  } else {
    console.log('PASS', message);
  }
}

async function call(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { status: response.status, data };
}

async function login(email) {
  const result = await call('/auth/login', { method: 'POST', body: { email, password: 'Password123!' } });
  assert(result.status === 200 && result.data.token, `login ${email} (${result.status} ${result.data?.error || ''})`);
  return result.data;
}

const customer = await login('customer@demo.io');
const support = await login('support@demo.io');
const qa = await login('qa@demo.io');
const dev = await login('dev@demo.io');
const dev2 = await login('dev2@demo.io');
const admin = await login('admin@demo.io');

const me = await call('/auth/me', { token: dev.token });
assert(me.status === 200 && me.data.user.role === 'developer', 'session persists via bearer token');

assert((await call('/dashboard', { token: customer.token })).status === 403, 'customer cannot open dashboard');
assert((await call('/settings/sla', { token: customer.token })).status === 403, 'customer cannot open settings');
assert((await call('/users', { token: customer.token })).status === 403, 'customer cannot list users');

const own = await call('/tickets', { token: customer.token });
assert(own.status === 200 && own.data.tickets.every((ticket) => !ticket.fixDocumentation && !ticket.qaRuns && !ticket.blockedReason && !ticket.priority), 'customer list hides internal fields and priority');

const hidden = await call('/tickets/T-103', { token: customer.token });
const hiddenText = JSON.stringify(hidden.data);
assert(hidden.status === 200, 'customer can open their ticket');
assert(!hiddenText.includes('trailing CRLF') && !hiddenText.includes('isInternalNote":true'), 'customer cannot see the internal note');
assert(!hiddenText.includes('fixDocumentation') && !hiddenText.includes('fixDocuments') && !hiddenText.includes('qaRuns') && !hiddenText.includes('qaResults'), 'customer payload omits fix docs and QA');

const visible = await call('/tickets/T-103', { token: dev.token });
assert(JSON.stringify(visible.data).includes('trailing CRLF'), 'developer sees the internal note');

const devOnNew = await call('/tickets/T-101', { token: dev.token });
assert(!devOnNew.data.ticket.availableActions.includes('claim'), 'developer has no claim on New');
const supportOnBacklog = await call('/tickets/T-102', { token: support.token });
assert(!supportOnBacklog.data.ticket.availableActions.includes('pick_up'), 'support has no pickup on Backlog');
const devOnBacklog = await call('/tickets/T-102', { token: dev.token });
assert(devOnBacklog.data.ticket.availableActions.includes('pick_up'), 'developer can pick up Backlog');

const aged = await call('/tickets/T-105', { token: admin.token });
assert(aged.data.ticket.sla.flags.includes('Delayed Testing'), 'T-105 shows Delayed Testing');
assert(aged.data.ticket.sla.flags.includes('Overall SLA Breached'), 'T-105 shows Overall SLA Breached');

const devUsers = await call('/users?role=developer', { token: dev.token });
assert(devUsers.data.users.every((user) => user.role === 'developer') && devUsers.data.users.length >= 2, 'reassign directory is developers only');
const supportUsers = await call('/users?role=support_qa', { token: support.token });
assert(supportUsers.data.users.every((user) => user.role === 'support_qa'), 'support directory excludes developers');

const dash = await call('/dashboard', { token: admin.token });
assert(dash.status === 200 && dash.data.stages.length === 8 && dash.data.resolution.length === 2 && dash.data.delays.length === 4 && Array.isArray(dash.data.workload), 'dashboard has stage, SLA, delay, and workload series');
assert(dash.data.kpis.avgResolutionDays == null || dash.data.kpis.avgResolutionDays > 0, 'average resolution is the mean close time, not a rounded zero');

const widened = await call('/settings/sla', {
  token: admin.token,
  method: 'PUT',
  body: { maxTotalResolutionDays: 20, maxTestingDays: 8, maxInProgressDays: 10, maxBlockedDays: 3, deployedAcceptanceWindowDays: 7, maxFailedTestSuites: 3, resolutionAtRiskDays: 4 },
});
assert(widened.status === 200, 'admin can save SLA settings');
const cleared = await call('/tickets/T-105', { token: admin.token });
assert(!cleared.data.ticket.sla.flags.includes('Delayed Testing') && cleared.data.ticket.sla.flags.includes('Overall SLA Breached'), 'raising the testing cap clears only Delayed Testing');
await call('/settings/sla', {
  token: admin.token,
  method: 'PUT',
  body: { maxTotalResolutionDays: 20, maxTestingDays: 5, maxInProgressDays: 10, maxBlockedDays: 3, deployedAcceptanceWindowDays: 7, maxFailedTestSuites: 3, resolutionAtRiskDays: 4 },
});

const created = await call('/tickets', {
  token: customer.token,
  method: 'POST',
  body: { title: 'Monthly export button spins indefinitely', description: 'The monthly export control never finishes and the page stays busy.', productArea: 'Reporting', productType: 'Monthly export', priority: 'critical' },
});
assert(created.status === 201 && created.data.ticket.customerStatus === 'Received' && !created.data.ticket.stage && !created.data.ticket.assignee && !created.data.ticket.priority, 'customer ticket is Received and hides the internal stage, owner, and priority');
const freshId = created.data.ticket.id;
const staffFresh = await call(`/tickets/${freshId}`, { token: support.token });
assert(staffFresh.data.ticket.priority === 'medium', 'a customer request is stored as medium for staff');

const onBehalf = await call('/tickets', {
  token: support.token,
  method: 'POST',
  body: { title: 'Customer called regarding invoice address update', description: 'Customer called and needs the billing address changed on the next invoice.', productArea: 'Billing', productType: 'Invoices', priority: 'low', customerId: customer.user.id },
});
assert(onBehalf.status === 201 && onBehalf.data.ticket.stage === 'New' && !onBehalf.data.ticket.assignee && onBehalf.data.ticket.priority === 'low', 'support can log a ticket for a customer and set priority');
const behalfId = onBehalf.data.ticket.id;

await call(`/tickets/${behalfId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${behalfId}/messages`, { token: support.token, method: 'POST', body: { body: 'Open Billing, choose the invoice profile, and save the new address.', isInternalNote: false } });
await call(`/tickets/${behalfId}/messages`, { token: customer.token, method: 'POST', body: { body: 'That worked, thank you!' } });
const resolved = await call(`/tickets/${behalfId}/actions`, {
  token: support.token,
  method: 'POST',
  body: { type: 'resolve_directly', resolutionSummary: 'Customer confirmed the billing address update instructions worked.' },
});
assert(resolved.status === 200 && resolved.data.ticket.stage === 'Done' && resolved.data.ticket.closedAt, 'New ticket can resolve directly to Done');
assert((await call(`/tickets/${behalfId}/messages`, { token: support.token, method: 'POST', body: { body: 'One more thing' } })).status === 409, 'closed ticket rejects new replies');

const claimDev = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'claim' } });
assert(claimDev.status === 403, 'developer cannot claim a New ticket through the API');
await call(`/tickets/${freshId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
const whatWentWrong = 'The monthly export button spins and never downloads a file.';
const stepsToReproduce = 'Open Reports, choose last month, click Export, and wait 30 seconds.';
const escalated = await call(`/tickets/${freshId}/actions`, {
  token: support.token,
  method: 'POST',
  body: { type: 'escalate_to_backlog', priority: 'urgent', note: 'Reproduced the spinning export.', productType: 'Monthly export', whatWentWrong, stepsToReproduce },
});
assert(escalated.status === 200 && escalated.data.ticket.stage === 'Backlog' && !escalated.data.ticket.assignee && escalated.data.ticket.priority === 'urgent', 'escalation clears the assignee and sets priority');
assert(escalated.data.ticket.whatWentWrong === whatWentWrong && escalated.data.ticket.stepsToReproduce === stepsToReproduce && escalated.data.ticket.productType === 'Monthly export', 'escalation stores the product, the failure, and the steps');
const customerBrief = await call(`/tickets/${freshId}`, { token: customer.token });
assert(!JSON.stringify(customerBrief.data).includes('never downloads a file') && !JSON.stringify(customerBrief.data).includes('stepsToReproduce'), 'customer cannot see what went wrong or the steps');
assert(customerBrief.data.ticket.productType === 'Monthly export' && customerBrief.data.ticket.customerStatus === 'In Progress' && !customerBrief.data.ticket.stage && !customerBrief.data.ticket.assignee, 'customer sees the product name and In Progress, not the owner or internal stage');

const shortBlock = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'mark_blocked', blockedReason: 'stuck' } });
assert(shortBlock.status === 403 || shortBlock.status === 400, 'block is unavailable before pickup');
const picked = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'pick_up' } });
assert(picked.status === 200 && picked.data.ticket.assignee?.id === dev.user.id && picked.data.ticket.stage === 'In Progress', 'developer pickup stamps the owner');
const tooShort = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'mark_blocked', blockedReason: 'stuck' } });
assert(tooShort.status === 400, 'short blocked reason is rejected');
const blocked = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'mark_blocked', blockedReason: 'Blocked awaiting staging API rate-limit increase from vendor' } });
assert(blocked.status === 200 && blocked.data.ticket.stage === 'Blocked' && blocked.data.ticket.blockedReason.includes('rate-limit'), 'valid block keeps the developer and stores the reason');
const resumed = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'resume' } });
assert(resumed.status === 200 && resumed.data.ticket.stage === 'In Progress', 'resume returns to In Progress');

function qaBody(verdict, summary, nextSteps, fixDocumentId, overallResult = verdict) {
  return {
    type: 'qa_review',
    verdict,
    fixDocumentId,
    overallResult,
    overallSummary: summary,
    nextSteps: overallResult === 'PASS' ? undefined : nextSteps,
    cases: [{
      majorNumber: 1,
      minorNumber: 1,
      title: 'Primary check',
      testingSteps: 'Follow the steps on the newest fix document and record what happens.',
      acceptanceCriteria: 'Pass when the behavior matches the acceptance criteria on that fix document.',
      actualResult: summary,
      evaluation: verdict,
    }],
  };
}

const fixV1 = {
  background: 'CSV export of a long date range loaded every row into memory and timed out.',
  context: 'Stream the CSV from a cursor so a large export can finish.',
  stepsToTest: 'Prerequisite: staging data with more than 10,000 rows. Export a range longer than 90 days.',
  acceptanceCriteria: 'Pass when the file downloads with the rows. Fail when the export times out.',
};
const shortFix = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'submit_to_testing', ...fixV1, background: 'too short' } });
assert(shortFix.status === 400, 'short fix documentation is rejected');
const toQa = await call(`/tickets/${freshId}/actions`, {
  token: dev.token,
  method: 'POST',
  body: { type: 'submit_to_testing', ...fixV1 },
});
assert(toQa.status === 200 && toQa.data.ticket.stage === 'Testing' && !toQa.data.ticket.assignee && toQa.data.ticket.lastFixDeveloper?.id === dev.user.id, 'testing releases the ticket to the support pool');
assert(toQa.data.ticket.fixDocuments?.length === 1 && toQa.data.ticket.fixDocuments[0].version === 1, 'first testing handoff saves fix document v1');

const oldQa = await call(`/tickets/${freshId}/actions`, {
  token: qa.token,
  method: 'POST',
  body: { type: 'qa_review', verdict: 'FAIL', qaNotes: 'Streamed export works for 10k rows, but UTF-8 BOM header is missing in Excel' },
});
assert(oldQa.status === 400, 'a QA note without test cases is rejected');
const failedQa = await call(`/tickets/${freshId}/actions`, {
  token: qa.token,
  method: 'POST',
  body: qaBody('FAIL', 'Streamed export works for 10k rows, but UTF-8 BOM header is missing in Excel', 'Add a UTF-8 BOM and submit a new fix document.', toQa.data.ticket.fixDocuments[0].id),
});
assert(failedQa.status === 403, 'unclaimed testing cannot record QA');
await call(`/tickets/${freshId}/actions`, { token: qa.token, method: 'POST', body: { type: 'claim' } });
const qaFail = await call(`/tickets/${freshId}/actions`, {
  token: qa.token,
  method: 'POST',
  body: qaBody('FAIL', 'Streamed export works for 10k rows, but UTF-8 BOM header is missing in Excel', 'Add a UTF-8 BOM and submit a new fix document.', toQa.data.ticket.fixDocuments[0].id),
});
assert(qaFail.status === 200 && qaFail.data.ticket.stage === 'In Progress' && qaFail.data.ticket.assignee?.id === dev.user.id, 'QA fail returns to the fix developer');
assert(qaFail.data.ticket.qaResults?.length === 1 && qaFail.data.ticket.qaResults[0].version === 1 && qaFail.data.ticket.qaResults[0].overallResult === 'FAIL' && qaFail.data.ticket.qaResults[0].nextSteps, 'failed suite is stored as QA Result v1');

const toQaAgain = await call(`/tickets/${freshId}/actions`, {
  token: dev.token,
  method: 'POST',
  body: {
    type: 'submit_to_testing',
    background: 'The streamed CSV was valid UTF-8, but Excel garbled the first column because the file had no byte-order mark.',
    context: 'Add a UTF-8 BOM so Excel and Google Sheets read the header as text.',
    stepsToTest: 'Prerequisite: the streamed export. Export about 25,000 rows and open the file in Excel and Google Sheets.',
    acceptanceCriteria: 'Pass when both programs show the header correctly. Fail when the first column is garbled.',
  },
});
assert(toQaAgain.data.ticket.fixDocuments?.length === 2 && toQaAgain.data.ticket.fixDocuments[0].version === 2, 'second testing handoff saves v2 above v1');
await call(`/tickets/${freshId}/actions`, { token: qa.token, method: 'POST', body: { type: 'claim' } });
const qaPass = await call(`/tickets/${freshId}/actions`, {
  token: qa.token,
  method: 'POST',
  body: qaBody('PASS', 'Verified UTF-8 BOM header and 25k-row export in Excel and Google Sheets', undefined, toQaAgain.data.ticket.fixDocuments[0].id),
});
assert(qaPass.status === 200 && qaPass.data.ticket.stage === 'Ready to Deploy' && qaPass.data.ticket.assignee?.id === dev.user.id, 'QA pass assigns the original developer');
assert(qaPass.data.ticket.qaResults?.length === 2 && qaPass.data.ticket.qaResults[0].version === 2 && qaPass.data.ticket.qaResults[0].overallResult === 'PASS' && qaPass.data.ticket.qaResults[1].overallResult === 'FAIL', 'both suites stay in version order');

const deployed = await call(`/tickets/${freshId}/actions`, { token: dev.token, method: 'POST', body: { type: 'mark_deployed', deploymentNotes: 'Deployed in release v2.14.3' } });
assert(deployed.status === 200 && deployed.data.ticket.stage === 'Deployed' && !deployed.data.ticket.assignee, 'deploy returns the ticket to the support pool');

await call(`/tickets/${freshId}/messages`, { token: support.token, method: 'POST', body: { body: 'The CSV export fix is live.', isInternalNote: false } });
await call(`/tickets/${freshId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${freshId}/messages`, { token: customer.token, method: 'POST', body: { body: 'Tested on our account—exports cleanly now!' } });
await call(`/tickets/${freshId}/messages`, { token: support.token, method: 'POST', body: { body: 'Customer is on legacy shard DB-04; watch timezone offset.', isInternalNote: true } });
const customerView = await call(`/tickets/${freshId}`, { token: customer.token });
assert(!JSON.stringify(customerView.data).includes('legacy shard'), 'customer cannot see a new internal note');
const devView = await call(`/tickets/${freshId}`, { token: dev.token });
assert(JSON.stringify(devView.data).includes('legacy shard') && JSON.stringify(devView.data).includes('exports cleanly'), 'developer sees public and internal thread together');

const done = await call(`/tickets/${freshId}/actions`, {
  token: support.token,
  method: 'POST',
  body: { type: 'confirm_acceptance', resolutionSummary: 'Customer confirmed the export works on their account.' },
});
assert(done.status === 200 && done.data.ticket.stage === 'Done' && done.data.ticket.history.length >= 8, 'acceptance closes the ticket and keeps the hand-off ledger');

const rejectSource = await call('/tickets', {
  token: customer.token,
  method: 'POST',
  body: { title: 'Custom date filter still fails after release', description: 'Filtering by a custom date range still returns an error after the last release.', productArea: 'Analytics', productType: 'Date filter' },
});
const rejectId = rejectSource.data.ticket.id;
await call(`/tickets/${rejectId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${rejectId}/actions`, { token: support.token, method: 'POST', body: { type: 'escalate_to_backlog', priority: 'urgent', productType: 'Date filter', whatWentWrong: 'A custom range still returns an error after release.', stepsToReproduce: 'Open Analytics, set a custom range, and apply the filter.' } });
await call(`/tickets/${rejectId}/actions`, { token: dev.token, method: 'POST', body: { type: 'pick_up' } });
const rejectTesting = await call(`/tickets/${rejectId}/actions`, { token: dev.token, method: 'POST', body: { type: 'submit_to_testing', background: 'A custom date range was dropped when the chart aggregation changed.', context: 'Keep the selected range when aggregation changes.', stepsToTest: 'Open Analytics, set a custom range, and switch Weekly to Monthly.', acceptanceCriteria: 'Pass when the dates remain. Fail when the range clears.' } });
await call(`/tickets/${rejectId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${rejectId}/actions`, { token: support.token, method: 'POST', body: qaBody('PASS', 'Date range stays selected after switching Weekly to Monthly.', undefined, rejectTesting.data.ticket.fixDocuments[0].id) });
await call(`/tickets/${rejectId}/actions`, { token: dev.token, method: 'POST', body: { type: 'mark_deployed', deploymentNotes: 'Deployed in release v2.14.4' } });
await call(`/tickets/${rejectId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${rejectId}/messages`, { token: customer.token, method: 'POST', body: { body: 'Still broken when filtering by custom date range.' } });
const rejected = await call(`/tickets/${rejectId}/actions`, {
  token: support.token,
  method: 'POST',
  body: { type: 'reject_fix', rejectionReason: 'Customer confirmed custom date range filter still triggers 500 error in prod' },
});
assert(rejected.status === 200 && rejected.data.ticket.stage === 'In Progress' && rejected.data.ticket.assignee?.id === dev.user.id, 'rejection reopens onto the fix developer');
assert(JSON.stringify(rejected.data).includes('500 error in prod'), 'rejection reason is on the ticket thread');

const spawnSource = await call('/tickets', {
  token: customer.token,
  method: 'POST',
  body: { title: 'Archived fiscal export follow-up', description: 'The main export bug is fixed, with a separate edge case for archived years.', productArea: 'Reporting', productType: 'Fiscal export' },
});
const spawnId = spawnSource.data.ticket.id;
await call(`/tickets/${spawnId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${spawnId}/actions`, { token: support.token, method: 'POST', body: { type: 'escalate_to_backlog', priority: 'medium', productType: 'Fiscal export', whatWentWrong: 'Archived fiscal years before 2020 are still wrong.', stepsToReproduce: 'Export an archived year and compare it with the ledger.' } });
await call(`/tickets/${spawnId}/actions`, { token: dev2.token, method: 'POST', body: { type: 'pick_up' } });
const spawnTesting = await call(`/tickets/${spawnId}/actions`, { token: dev2.token, method: 'POST', body: { type: 'submit_to_testing', background: 'The current-year export path used the wrong ledger query.', context: 'Correct the current-year path and leave archived years unchanged.', stepsToTest: 'Export the current fiscal year and compare the file with the ledger.', acceptanceCriteria: 'Pass when the current year matches the ledger. Fail when archived years change.' } });
await call(`/tickets/${spawnId}/actions`, { token: qa.token, method: 'POST', body: { type: 'claim' } });
await call(`/tickets/${spawnId}/actions`, { token: qa.token, method: 'POST', body: qaBody('PASS', 'Current year export matches the ledger in staging.', undefined, spawnTesting.data.ticket.fixDocuments[0].id) });
await call(`/tickets/${spawnId}/actions`, { token: dev2.token, method: 'POST', body: { type: 'mark_deployed', deploymentNotes: 'Deployed in release v2.14.5' } });
await call(`/tickets/${spawnId}/actions`, { token: support.token, method: 'POST', body: { type: 'claim' } });
const spawned = await call(`/tickets/${spawnId}/actions`, {
  token: support.token,
  method: 'POST',
  body: {
    type: 'spawn_followup',
    title: 'Edge case from archived fiscal years',
    description: 'Main bug is fixed. Separate edge case when exporting archived fiscal years prior to 2020.',
    priority: 'medium',
  },
});
assert(spawned.status === 200 && spawned.data.ticket.stage === 'Done' && spawned.data.spawnedTicketId, 'spawn closes the parent and returns the child id');
const child = await call(`/tickets/${spawned.data.spawnedTicketId}`, { token: dev2.token });
assert(child.data.ticket.parent?.id === spawnId && child.data.ticket.stage === 'In Progress' && child.data.ticket.assignee?.id === dev2.user.id, 'child is linked and assigned to the fix developer');
assert(child.data.ticket.whatWentWrong?.includes('archived fiscal years') && child.data.ticket.productType === 'Fiscal export', 'the follow-up keeps the product type and the edge case as what went wrong');

const reassigned = await call(`/tickets/${rejectId}/actions`, { token: dev.token, method: 'POST', body: { type: 'reassign', assigneeId: dev2.user.id } });
assert(reassigned.status === 200 && reassigned.data.ticket.assignee?.id === dev2.user.id, 'developer can reassign inside the developer team');
const wrongTeam = await call(`/tickets/${rejectId}/actions`, { token: dev2.token, method: 'POST', body: { type: 'reassign', assigneeId: support.user.id } });
assert(wrongTeam.status === 400, 'developer reassign rejects a support user');
const supportReassign = await call(`/tickets/${rejectId}/actions`, { token: support.token, method: 'POST', body: { type: 'reassign', assigneeId: dev.user.id } });
assert(supportReassign.status === 403, 'support cannot reassign a developer-owned ticket');
const fromTeammate = await call(`/tickets/${rejectId}/actions`, { token: dev.token, method: 'POST', body: { type: 'reassign', assigneeId: dev.user.id } });
assert(fromTeammate.status === 200 && fromTeammate.data.ticket.assignee?.id === dev.user.id, 'a developer who does not own the ticket can reassign it inside the team');

await call('/auth/logout', { token: dev.token, method: 'POST' });
const afterLogout = await call('/auth/me', { token: dev.token });
assert(afterLogout.status === 401, 'logout ends the session');

if (failed) {
  console.error(`\n${failed} smoke check(s) failed`);
  process.exit(1);
}
console.log('\nAll smoke checks passed');
